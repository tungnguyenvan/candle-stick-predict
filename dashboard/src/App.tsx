import { useEffect, useState, useCallback, useRef } from 'react';
import CandleChart from './components/CandleChart';
import AccuracyTable from './components/AccuracyTable';
import ForecastComparisonTable from './components/ForecastComparisonTable';
import { fetchPredictions, fetchPredictionsBefore } from './api';
import type { OhlcvCandle, PredictionRecord } from './types';

const REFRESH_INTERVAL_MS = 60_000;
const INITIAL_LOAD = 50;
const PAGE_SIZE = 50;

export default function App() {
  const [records, setRecords] = useState<PredictionRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const hasMoreRef = useRef(true);

  const load = useCallback(async () => {
    try {
      const data = await fetchPredictions(INITIAL_LOAD);
      setRecords(data);
      hasMoreRef.current = data.length === INITIAL_LOAD;
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMoreRef.current) return;
    setLoadingMore(true);
    try {
      setRecords((prev) => {
        // find oldest contextEndTime
        const oldest = prev.reduce(
          (min, r) => Math.min(min, Number(r.contextEndTime)),
          Number.MAX_SAFE_INTEGER,
        );
        fetchPredictionsBefore(oldest, PAGE_SIZE).then((older) => {
          if (older.length < PAGE_SIZE) hasMoreRef.current = false;
          if (older.length === 0) return;
          setRecords((cur) => {
            const map = new Map(cur.map((r) => [r.id, r]));
            older.forEach((r) => map.set(r.id, r));
            return [...map.values()];
          });
        });
        return prev;
      });
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore]);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [load]);

  const sortedByContextTimeDesc = [...records].sort(
    (a, b) => Number(b.contextEndTime) - Number(a.contextEndTime),
  );
  const latestRecord = sortedByContextTimeDesc[0] ?? null;

  const recentPredicted: OhlcvCandle[] = latestRecord
    ? (JSON.parse(latestRecord.predictedJson) as OhlcvCandle[])
    : [];

  // These actual candles align 1:1 with the latest predicted timestamps once validated.
  const forecastActual: OhlcvCandle[] = latestRecord?.actualJson
    ? (JSON.parse(latestRecord.actualJson) as OhlcvCandle[])
    : [];

  const actualByTime = new Map<number, OhlcvCandle>();
  sortedByContextTimeDesc.forEach((record) => {
    const contextCandles = JSON.parse(record.contextJson || '[]') as OhlcvCandle[];
    contextCandles.forEach((candle) => actualByTime.set(candle.open_time, candle));

    if (record.actualJson) {
      const validatedActual = JSON.parse(record.actualJson) as OhlcvCandle[];
      validatedActual.forEach((candle) => actualByTime.set(candle.open_time, candle));
    }
  });
  const actual = [...actualByTime.values()].sort((a, b) => a.open_time - b.open_time);

  const recentStartTime = recentPredicted.length > 0 ? recentPredicted[0].open_time : Number.MAX_SAFE_INTEGER;
  const historyCloseByTime = new Map<number, number>();
  sortedByContextTimeDesc.slice(1).forEach((record) => {
    const predictedCandles = JSON.parse(record.predictedJson) as OhlcvCandle[];
    predictedCandles.forEach((candle) => {
      if (candle.open_time < recentStartTime && !historyCloseByTime.has(candle.open_time)) {
        historyCloseByTime.set(candle.open_time, candle.close);
      }
    });
  });
  const historicalPredictedLine = [...historyCloseByTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([open_time, close]) => ({ open_time, close }));

  // Build prediction batches for hover overlay: sorted by contextEndTime ascending
  const predictedBatches = sortedByContextTimeDesc
    .map((record) => ({
      contextEndTime: Number(record.contextEndTime),
      candles: (JSON.parse(record.predictedJson) as OhlcvCandle[]).filter(
        (c) => c.open_time > Number(record.contextEndTime),
      ),
    }))
    .filter((b) => b.candles.length > 0)
    .sort((a, b) => a.contextEndTime - b.contextEndTime);

  return (
    <div className="min-h-screen p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">BTC/USDT · 5m · Kronos Forecast</h1>
          <p className="text-gray-400 text-sm mt-1">
            Live prediction vs actual — powered by{' '}
            <span className="text-sky-400">NeoQuasar/Kronos-small</span>
          </p>
        </div>
        <button
          onClick={load}
          className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 text-sm transition-colors"
        >
          Refresh
        </button>
      </header>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-950 border border-red-800 px-4 py-3 text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Legend */}
      <div className="flex gap-6 text-sm">
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-green-500 inline-block" />
          Actual (up)
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-red-500 inline-block" />
          Actual (down)
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-sky-400 inline-block" />
          Latest forecast 10 candles (up)
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-pink-400 inline-block" />
          Latest forecast 10 candles (down)
        </span>
        <span className="flex items-center gap-2">
          <span className="w-5 h-0.5 bg-blue-300 inline-block" />
          Older forecasts (line)
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm border border-sky-300 bg-sky-300/30 inline-block" />
          Hover ghost forecast
        </span>
      </div>

      {/* Chart */}
      {loading ? (
        <div className="w-full h-96 rounded-lg border border-gray-800 flex items-center justify-center text-gray-500">
          Loading…
        </div>
      ) : (
        <CandleChart
          actual={actual}
          recentPredicted={recentPredicted}
          historicalPredictedLine={historicalPredictedLine}
          predictedBatches={predictedBatches}
          onLoadMore={loadMore}
          loadingMore={loadingMore}
        />
      )}

      <section>
        <h2 className="text-lg font-semibold text-white mb-3">Latest 10 Forecast Candles</h2>
        <p className="text-sm text-gray-400 mb-3">
          One row = one candle in the latest forecast batch. Actual columns are filled after candles close.
        </p>
        <ForecastComparisonTable predicted={recentPredicted} actual={forecastActual} />
      </section>

      {/* Accuracy table */}
      <section>
        <h2 className="text-lg font-semibold text-white mb-3">Accuracy Statistics</h2>
        <AccuracyTable records={records} />
      </section>

      <footer className="text-center text-gray-600 text-xs pb-4">
        Data from Binance · Predictions by Kronos · Refresh every 60s
      </footer>
    </div>
  );
}
