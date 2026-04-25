import { PrismaClient } from '@prisma/client';
import { fetchCandlesSince } from './binanceClient';
import { computeErrors } from './metrics';
import type { OhlcvCandle } from './types';

const prisma = new PrismaClient();
const SYMBOL = process.env.SYMBOL ?? 'BTC/USDT';
const TIMEFRAME = process.env.TIMEFRAME ?? '5m';
const NUM_PREDICTIONS = 10;
const INTERVAL_MS = 5 * 60 * 1000;

interface CliArgs {
  fromMs: number;
  toMs: number;
}

function parseTime(value: string): number {
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && asNumber > 0) return asNumber;

  const asDate = Date.parse(value);
  if (!Number.isNaN(asDate)) return asDate;

  throw new Error(`Cannot parse time value: ${value}`);
}

function parseArgs(argv: string[]): CliArgs {
  const now = Date.now();
  let fromMs = now - 24 * 60 * 60 * 1000;
  let toMs = now;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === '--from') {
      fromMs = parseTime(argv[i + 1]);
      i += 1;
      continue;
    }

    if (token === '--to') {
      toMs = parseTime(argv[i + 1]);
      i += 1;
      continue;
    }

    if (token === '--hours') {
      const hours = Number(argv[i + 1]);
      if (!Number.isFinite(hours) || hours <= 0) {
        throw new Error(`Invalid hours: ${argv[i + 1]}`);
      }
      fromMs = now - hours * 60 * 60 * 1000;
      toMs = now;
      i += 1;
      continue;
    }
  }

  return { fromMs, toMs };
}

async function run(): Promise<void> {
  const { fromMs, toMs } = parseArgs(process.argv.slice(2));
  const now = Date.now();

  console.log('Manual validation started');
  console.log(`Range: ${new Date(fromMs).toISOString()} -> ${new Date(toMs).toISOString()}`);

  const pending = await prisma.prediction.findMany({
    where: {
      validated: false,
      contextEndTime: {
        gte: BigInt(fromMs),
        lte: BigInt(toMs),
      },
    },
    orderBy: { contextEndTime: 'asc' },
  });

  let validatedCount = 0;
  let skippedNotClosed = 0;
  let skippedNoActual = 0;
  let failed = 0;

  for (const record of pending) {
    try {
      const predictedCandles: OhlcvCandle[] = JSON.parse(record.predictedJson);
      if (predictedCandles.length === 0) continue;

      const lastPredictedTime = predictedCandles[predictedCandles.length - 1].open_time;
      if (lastPredictedTime + INTERVAL_MS > now) {
        skippedNotClosed += 1;
        continue;
      }

      const sinceMs = predictedCandles[0].open_time;
      const actualCandles = await fetchCandlesSince(SYMBOL, TIMEFRAME, sinceMs, NUM_PREDICTIONS);

      const actualMap = new Map<number, OhlcvCandle>(
        actualCandles.map((candle) => [candle.open_time, candle]),
      );

      const alignedActual = predictedCandles
        .map((pred) => actualMap.get(pred.open_time))
        .filter((candle): candle is OhlcvCandle => candle !== undefined);

      if (alignedActual.length === 0) {
        skippedNoActual += 1;
        continue;
      }

      const alignedPred = predictedCandles.slice(0, alignedActual.length);
      const { mae, rmse } = computeErrors(alignedPred, alignedActual);

      await prisma.prediction.update({
        where: { id: record.id },
        data: {
          actualJson: JSON.stringify(alignedActual),
          mae,
          rmse,
          validated: true,
        },
      });

      validatedCount += 1;
    } catch (err) {
      failed += 1;
      console.error(`Validation failed for record #${record.id}:`, err);
    }
  }

  console.log('Manual validation finished');
  console.log(
    JSON.stringify(
      {
        candidates: pending.length,
        validated: validatedCount,
        skippedNotClosed,
        skippedNoActual,
        failed,
      },
      null,
      2,
    ),
  );
}

run()
  .catch((err) => {
    console.error('Manual validation failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
