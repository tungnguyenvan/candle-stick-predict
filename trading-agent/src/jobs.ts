import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import { fetchCandles, fetchCandlesSince } from './binanceClient';
import { getPrediction } from './predictClient';
import { computeErrors } from './metrics';
import type { OhlcvCandle } from './types';

const prisma = new PrismaClient();
const SYMBOL = process.env.SYMBOL ?? 'BTC/USDT';
const TIMEFRAME = process.env.TIMEFRAME ?? '5m';
const CONTEXT_CANDLES = 512;
const NUM_PREDICTIONS = 10;

// ---------------------------------------------------------------------------
// Prediction Job – runs every 5 minutes
// ---------------------------------------------------------------------------
async function runPredictionJob(): Promise<void> {
  console.log(`[${new Date().toISOString()}] Running prediction job...`);

  let candles: OhlcvCandle[];
  try {
    candles = await fetchCandles(SYMBOL, TIMEFRAME, CONTEXT_CANDLES);
  } catch (err) {
    console.error('Failed to fetch candles from Binance:', err);
    return;
  }

  if (candles.length === 0) {
    console.warn('Received empty candle list, skipping.');
    return;
  }

  let prediction;
  try {
    prediction = await getPrediction(candles, NUM_PREDICTIONS);
  } catch (err) {
    console.error('Failed to get prediction:', err);
    return;
  }

  const contextEndTime = BigInt(candles[candles.length - 1].open_time);
  // Save last 30 context candles to display as "actual" history on the chart
  const contextCandles = candles.slice(-30);

  await prisma.prediction.create({
    data: {
      contextEndTime,
      contextJson: JSON.stringify(contextCandles),
      predictedJson: JSON.stringify(prediction.predicted_candles),
    },
  });

  console.log(
    `[${new Date().toISOString()}] Saved prediction for context ending ${contextEndTime}`,
  );
}

// ---------------------------------------------------------------------------
// Validator Job – runs every 5 minutes (offset by ~1 s so it runs after the
// prediction job populates new rows)
// ---------------------------------------------------------------------------
async function runValidatorJob(): Promise<void> {
  console.log(`[${new Date().toISOString()}] Running validator job...`);

  // Find predictions that are not yet validated and whose last predicted
  // candle's open_time is in the past.
  const pending = await prisma.prediction.findMany({
    where: { validated: false },
    orderBy: { createdAt: 'asc' },
    take: 20,
  });

  const intervalMs = 5 * 60 * 1000;
  const now = Date.now();

  for (const record of pending) {
    const predictedCandles: OhlcvCandle[] = JSON.parse(record.predictedJson);
    const lastPredictedTime = predictedCandles[predictedCandles.length - 1].open_time;

    // Only validate once all predicted candles have closed
    if (lastPredictedTime + intervalMs > now) continue;

    const sinceMs = predictedCandles[0].open_time;
    let actualCandles: OhlcvCandle[];

    try {
      actualCandles = await fetchCandlesSince(SYMBOL, TIMEFRAME, sinceMs, NUM_PREDICTIONS);
    } catch (err) {
      console.error(`Failed to fetch actual candles for prediction ${record.id}:`, err);
      continue;
    }

    // Align by open_time
    const actualMap = new Map<number, OhlcvCandle>(
      actualCandles.map((c) => [c.open_time, c]),
    );
    const aligned: OhlcvCandle[] = predictedCandles
      .map((p) => actualMap.get(p.open_time))
      .filter((c): c is OhlcvCandle => c !== undefined);

    if (aligned.length === 0) continue;

    const { mae, rmse } = computeErrors(predictedCandles.slice(0, aligned.length), aligned);

    await prisma.prediction.update({
      where: { id: record.id },
      data: {
        actualJson: JSON.stringify(aligned),
        mae,
        rmse,
        validated: true,
      },
    });

    console.log(
      `[${new Date().toISOString()}] Validated prediction ${record.id}: MAE=${mae.toFixed(2)} RMSE=${rmse.toFixed(2)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------
export function startJobs(): void {
  // Every 5 minutes at :00 seconds
  cron.schedule('*/5 * * * *', () => {
    runPredictionJob().catch((err) => console.error('Prediction job threw:', err));
  });

  // Every 5 minutes at :01 seconds (slight offset)
  cron.schedule('*/5 * * * *', () => {
    setTimeout(() => {
      runValidatorJob().catch((err) => console.error('Validator job threw:', err));
    }, 1000);
  });

  console.log('Cron jobs scheduled.');
}
