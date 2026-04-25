import { useEffect, useRef, useState } from 'react';
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type MouseEventParams,
  type LineData,
  type Time,
  ColorType,
  CrosshairMode,
} from 'lightweight-charts';
import type { OhlcvCandle } from '../types';

export interface ForecastLinePoint {
  open_time: number;
  close: number;
}

interface PredictedBatch {
  contextEndTime: number;
  candles: OhlcvCandle[];
}

interface Props {
  actual: OhlcvCandle[];
  recentPredicted: OhlcvCandle[];
  historicalPredictedLine: ForecastLinePoint[];
  predictedBatches: PredictedBatch[];
  onLoadMore?: () => void;
  loadingMore?: boolean;
}

function toBar(c: OhlcvCandle): CandlestickData {
  return {
    time: (c.open_time / 1000) as Time,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
  };
}

function toLine(point: ForecastLinePoint): LineData {
  return {
    time: (point.open_time / 1000) as Time,
    value: point.close,
  };
}

export default function CandleChart({
  actual,
  recentPredicted,
  historicalPredictedLine,
  predictedBatches,
  onLoadMore,
  loadingMore,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const actualSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const recentPredictedSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const historicalPredictedLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const hoverPredictedSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const predictedBatchesRef = useRef<PredictedBatch[]>([]);
  const hasFitRef = useRef(false);
  const onLoadMoreRef = useRef<(() => void) | undefined>(undefined);
  const loadingMoreRef = useRef(false);

  const [size, setSize] = useState({ width: 800, height: 400 });

  // Track container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Create chart once
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      width: size.width,
      height: size.height,
      layout: {
        background: { type: ColorType.Solid, color: '#030712' },
        textColor: '#9ca3af',
      },
      grid: {
        vertLines: { color: '#1f2937' },
        horzLines: { color: '#1f2937' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: { borderColor: '#374151', timeVisible: true, secondsVisible: false },
    });
    chartRef.current = chart;

    actualSeriesRef.current = chart.addCandlestickSeries({
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
    });

    recentPredictedSeriesRef.current = chart.addCandlestickSeries({
      upColor: '#38bdf8',
      downColor: '#f472b6',
      borderVisible: true,
      borderUpColor: '#38bdf8',
      borderDownColor: '#f472b6',
      wickUpColor: '#38bdf8',
      wickDownColor: '#f472b6',
    });

    historicalPredictedLineRef.current = chart.addLineSeries({
      color: '#93c5fd',
      lineWidth: 2,
      lastValueVisible: false,
      priceLineVisible: false,
    });

    hoverPredictedSeriesRef.current = chart.addCandlestickSeries({
      upColor: 'rgba(56, 189, 248, 0.28)',
      downColor: 'rgba(244, 114, 182, 0.28)',
      borderVisible: true,
      borderUpColor: 'rgba(56, 189, 248, 0.55)',
      borderDownColor: 'rgba(244, 114, 182, 0.55)',
      wickUpColor: 'rgba(56, 189, 248, 0.55)',
      wickDownColor: 'rgba(244, 114, 182, 0.55)',
      lastValueVisible: false,
      priceLineVisible: false,
    });

    const onCrosshairMove = (param: MouseEventParams<Time>) => {
      const hoverSeries = hoverPredictedSeriesRef.current;
      if (!hoverSeries) return;

      if (!param.time || typeof param.time !== 'number') {
        hoverSeries.setData([]);
        return;
      }

      const tsMs = (param.time as number) * 1000;
      const batches = predictedBatchesRef.current;

      // Find the batch whose contextEndTime is closest to (but before) the hovered time
      // i.e., the most recent batch that was generated before the hovered candle
      let bestBatch: PredictedBatch | null = null;
      for (const b of batches) {
        if (b.contextEndTime <= tsMs) {
          bestBatch = b;
        } else {
          break;
        }
      }

      // Also check if hovered time falls within any batch's prediction window
      if (!bestBatch) {
        hoverSeries.setData([]);
        return;
      }

      // Check the batch predictions cover this time
      const firstCandleMs = bestBatch.candles[0]?.open_time ?? 0;
      const lastCandleMs = bestBatch.candles[bestBatch.candles.length - 1]?.open_time ?? 0;
      if (tsMs < firstCandleMs - 300_000 || tsMs > lastCandleMs + 300_000) {
        hoverSeries.setData([]);
        return;
      }

      hoverSeries.setData(bestBatch.candles.map(toBar));
    };

    chart.subscribeCrosshairMove(onCrosshairMove);

    // Trigger loadMore when user scrolls near left edge
    const onRangeChange = (range: { from: number; to: number } | null) => {
      if (!range) return;
      if (range.from <= 5 && !loadingMoreRef.current) {
        onLoadMoreRef.current?.();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChange);

    return () => {
      chart.unsubscribeCrosshairMove(onCrosshairMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRangeChange);
      chart.remove();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resize
  useEffect(() => {
    chartRef.current?.applyOptions({ width: size.width, height: size.height });
  }, [size]);

  // Keep loadMore refs in sync so the scroll handler can call without stale closures
  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
    loadingMoreRef.current = loadingMore ?? false;
  }, [onLoadMore, loadingMore]);

  // Update data
  useEffect(() => {
    if (!actualSeriesRef.current || !recentPredictedSeriesRef.current || !historicalPredictedLineRef.current) return;
    actualSeriesRef.current.setData(actual.map(toBar));
    recentPredictedSeriesRef.current.setData(recentPredicted.map(toBar));
    historicalPredictedLineRef.current.setData(historicalPredictedLine.map(toLine));
    // Fit content only on first data load so scroll position isn't reset when loadMore appends
    if (!hasFitRef.current && actual.length > 0) {
      chartRef.current?.timeScale().fitContent();
      hasFitRef.current = true;
    }
  }, [actual, recentPredicted, historicalPredictedLine]);

  useEffect(() => {
    predictedBatchesRef.current = predictedBatches;
  }, [predictedBatches]);

  return (
    <div className="relative w-full h-96">
      <div ref={containerRef} className="w-full h-full rounded-lg overflow-hidden border border-gray-800" />
      {loadingMore && (
        <div className="absolute top-2 left-3 bg-gray-900/80 text-sky-400 text-xs px-2 py-1 rounded">
          Loading older data…
        </div>
      )}
    </div>
  );
}
