import type { OhlcvCandle } from '../types';

interface Props {
  predicted: OhlcvCandle[];
  actual: OhlcvCandle[];
}

function fmt(n?: number): string {
  if (n == null) return '—';
  return n.toFixed(2);
}

export default function ForecastComparisonTable({ predicted, actual }: Props) {
  const actualByTime = new Map<number, OhlcvCandle>(
    actual.map((candle) => [candle.open_time, candle]),
  );

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-800">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-900 text-gray-400 uppercase text-xs tracking-wider">
          <tr>
            <th className="px-3 py-3 text-left">Time</th>
            <th className="px-3 py-3 text-right">Pred O</th>
            <th className="px-3 py-3 text-right">Pred H</th>
            <th className="px-3 py-3 text-right">Pred L</th>
            <th className="px-3 py-3 text-right">Pred C</th>
            <th className="px-3 py-3 text-right">Actual O</th>
            <th className="px-3 py-3 text-right">Actual H</th>
            <th className="px-3 py-3 text-right">Actual L</th>
            <th className="px-3 py-3 text-right">Actual C</th>
            <th className="px-3 py-3 text-right">Δ Close</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800">
          {predicted.length === 0 && (
            <tr>
              <td colSpan={10} className="px-4 py-6 text-center text-gray-500">
                No prediction candles in this batch.
              </td>
            </tr>
          )}

          {predicted.map((pred) => {
            const act = actualByTime.get(pred.open_time);
            const closeDelta = act ? act.close - pred.close : undefined;

            return (
              <tr key={pred.open_time} className="hover:bg-gray-900 transition-colors">
                <td className="px-3 py-2.5 text-gray-300 font-mono whitespace-nowrap">
                  {new Date(pred.open_time).toLocaleString()}
                </td>

                <td className="px-3 py-2.5 text-right font-mono text-sky-300">{fmt(pred.open)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-sky-300">{fmt(pred.high)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-sky-300">{fmt(pred.low)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-sky-300">{fmt(pred.close)}</td>

                <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{fmt(act?.open)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{fmt(act?.high)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{fmt(act?.low)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{fmt(act?.close)}</td>

                <td
                  className={`px-3 py-2.5 text-right font-mono ${
                    closeDelta == null
                      ? 'text-gray-500'
                      : closeDelta >= 0
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  {closeDelta == null ? 'pending' : closeDelta.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
