import { PrismaClient } from '@prisma/client';
import { fetchCandlesSince } from './binanceClient';
import { getPrediction } from './predictClient';
import type { OhlcvCandle } from './types';

const prisma = new PrismaClient();

const SYMBOL = process.env.SYMBOL ?? 'BTC/USDT';
const TIMEFRAME = process.env.TIMEFRAME ?? '5m';
const CONTEXT_CANDLES = 512;
const NUM_PREDICTIONS = 10;
const DISPLAY_CONTEXT_CANDLES = 30;
const FETCH_PAGE_LIMIT = 1000;

export interface BackfillOptions {
  fromMs: number;
  toMs: number;
}

export interface BackfillResult {
  requested: number;
  created: number;
  skippedExisting: number;
  skippedInsufficientContext: number;
  skippedMissingCandle: number;
  skippedGapInContext: number;
  failed: number;
}

function timeframeToMs(timeframe: string): number {
  const match = timeframe.match(/^(\d+)([smhd])$/);
  if (!match) {
    throw new Error(`Unsupported timeframe format: ${timeframe}`);
  }

  const amount = Number(match[1]);
  const unit = match[2];

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid timeframe value: ${timeframe}`);
  }

  const unitMs: Record<string, number> = {
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };

  return amount * unitMs[unit];
}

function alignDown(tsMs: number, stepMs: number): number {
  return Math.floor(tsMs / stepMs) * stepMs;
}

function hasContinuousContext(context: OhlcvCandle[], stepMs: number): boolean {
  for (let i = 1; i < context.length; i += 1) {
    if (context[i].open_time - context[i - 1].open_time !== stepMs) {
      return false;
    }
  }
  return true;
}

async function fetchCandlesInRange(
  symbol: string,
  timeframe: string,
  fromMs: number,
  toMs: number,
  stepMs: number,
): Promise<OhlcvCandle[]> {
  const all: OhlcvCandle[] = [];
  let cursor = fromMs;

  while (cursor <= toMs) {
    const page = await fetchCandlesSince(symbol, timeframe, cursor, FETCH_PAGE_LIMIT);
    if (page.length === 0) break;

    const inRange = page.filter((candle) => candle.open_time <= toMs);
    all.push(...inRange);

    const lastTs = page[page.length - 1].open_time;
    if (lastTs < cursor) break;

    const nextCursor = lastTs + stepMs;
    if (nextCursor <= cursor) break;
    cursor = nextCursor;

    // When we have reached or passed the target range end, stop paging.
    if (lastTs >= toMs) break;
  }

  const dedup = new Map<number, OhlcvCandle>();
  all.forEach((candle) => {
    if (candle.open_time >= fromMs && candle.open_time <= toMs) {
      dedup.set(candle.open_time, candle);
    }
  });

  return [...dedup.values()].sort((a, b) => a.open_time - b.open_time);
}

export async function runBackfillPredictions(options: BackfillOptions): Promise<BackfillResult> {
  const stepMs = timeframeToMs(TIMEFRAME);
  const alignedFrom = alignDown(options.fromMs, stepMs);
  const alignedTo = alignDown(options.toMs, stepMs);

  if (alignedTo < alignedFrom) {
    throw new Error('Invalid backfill range: toMs is earlier than fromMs');
  }

  const historyStart = alignedFrom - (CONTEXT_CANDLES - 1) * stepMs;

  const candles = await fetchCandlesInRange(
    SYMBOL,
    TIMEFRAME,
    historyStart,
    alignedTo,
    stepMs,
  );

  const candleIndexByTime = new Map<number, number>();
  candles.forEach((candle, idx) => {
    candleIndexByTime.set(candle.open_time, idx);
  });

  const existing = await prisma.prediction.findMany({
    where: {
      contextEndTime: {
        gte: BigInt(alignedFrom),
        lte: BigInt(alignedTo),
      },
    },
    select: { contextEndTime: true },
  });

  const existingContextTimes = new Set(existing.map((row) => row.contextEndTime.toString()));

  const result: BackfillResult = {
    requested: 0,
    created: 0,
    skippedExisting: 0,
    skippedInsufficientContext: 0,
    skippedMissingCandle: 0,
    skippedGapInContext: 0,
    failed: 0,
  };

  for (let targetTs = alignedFrom; targetTs <= alignedTo; targetTs += stepMs) {
    result.requested += 1;

    if (existingContextTimes.has(String(targetTs))) {
      result.skippedExisting += 1;
      continue;
    }

    const idx = candleIndexByTime.get(targetTs);
    if (idx === undefined) {
      result.skippedMissingCandle += 1;
      continue;
    }

    if (idx < CONTEXT_CANDLES - 1) {
      result.skippedInsufficientContext += 1;
      continue;
    }

    const context = candles.slice(idx - CONTEXT_CANDLES + 1, idx + 1);
    if (context.length !== CONTEXT_CANDLES || !hasContinuousContext(context, stepMs)) {
      result.skippedGapInContext += 1;
      continue;
    }

    try {
      const prediction = await getPrediction(context, NUM_PREDICTIONS);

      await prisma.prediction.create({
        data: {
          contextEndTime: BigInt(targetTs),
          contextJson: JSON.stringify(context.slice(-DISPLAY_CONTEXT_CANDLES)),
          predictedJson: JSON.stringify(prediction.predicted_candles),
        },
      });

      result.created += 1;
    } catch (err) {
      result.failed += 1;
      console.error(`Backfill failed at ${new Date(targetTs).toISOString()}:`, err);
    }
  }

  return result;
}

export async function closeBackfillResources(): Promise<void> {
  await prisma.$disconnect();
}
