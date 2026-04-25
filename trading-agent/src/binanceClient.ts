import ccxt from 'ccxt';
import type { OhlcvCandle } from './types';

const exchange = new ccxt.binance({
  enableRateLimit: true,
});

/**
 * Fetch the most recent `limit` candles for the given symbol/timeframe.
 */
export async function fetchCandles(
  symbol: string,
  timeframe: string,
  limit: number,
): Promise<OhlcvCandle[]> {
  const raw = await exchange.fetchOHLCV(symbol, timeframe, undefined, limit);
  return raw.map((row) => ({
    open_time: row[0] as number,
    open: row[1] as number,
    high: row[2] as number,
    low: row[3] as number,
    close: row[4] as number,
    volume: row[5] as number,
  }));
}

/**
 * Fetch candles that start at or after `sinceMs`.
 */
export async function fetchCandlesSince(
  symbol: string,
  timeframe: string,
  sinceMs: number,
  limit: number,
): Promise<OhlcvCandle[]> {
  const raw = await exchange.fetchOHLCV(symbol, timeframe, sinceMs, limit);
  return raw.map((row) => ({
    open_time: row[0] as number,
    open: row[1] as number,
    high: row[2] as number,
    low: row[3] as number,
    close: row[4] as number,
    volume: row[5] as number,
  }));
}
