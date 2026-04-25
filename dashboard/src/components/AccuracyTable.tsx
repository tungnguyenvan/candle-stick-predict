import type { PredictionRecord } from '../types';

interface Props {
  records: PredictionRecord[];
}

function fmt(n: number, decimals = 2): string {
  return n.toFixed(decimals);
}

function pct(n: number): string {
  return (n * 100).toFixed(1) + '%';
}

export default function AccuracyTable({ records }: Props) {
  const validated = records.filter((r) => r.validated && r.mae != null && r.rmse != null);

  if (validated.length === 0) {
    return (
      <div className="rounded-lg border border-gray-800 px-6 py-8 text-center text-gray-500 text-sm">
        No validated predictions yet.
      </div>
    );
  }

  const maes = validated.map((r) => r.mae as number);
  const rmses = validated.map((r) => r.rmse as number);

  const avgMae = maes.reduce((s, v) => s + v, 0) / maes.length;
  const avgRmse = rmses.reduce((s, v) => s + v, 0) / rmses.length;
  const minMae = Math.min(...maes);
  const maxMae = Math.max(...maes);
  const minRmse = Math.min(...rmses);
  const maxRmse = Math.max(...rmses);

  // Latest close price (from the most recent validated record's contextJson)
  const lastRecord = [...validated].sort((a, b) => Number(b.contextEndTime) - Number(a.contextEndTime))[0];
  const lastClose: number | null = (() => {
    try {
      const ctx = JSON.parse(lastRecord?.contextJson || '[]') as { close: number }[];
      return ctx.length > 0 ? ctx[ctx.length - 1].close : null;
    } catch { return null; }
  })();

  // MAE as % of price
  const maeRelative = lastClose ? avgMae / lastClose : null;
  const rmseRelative = lastClose ? avgRmse / lastClose : null;

  // Direction accuracy: count predictions where close went in the right direction
  let dirCorrect = 0;
  let dirTotal = 0;
  validated.forEach((r) => {
    try {
      const predicted = JSON.parse(r.predictedJson) as { close: number; open_time: number }[];
      const actual = JSON.parse(r.actualJson || '[]') as { close: number; open_time: number }[];
      const ctx = JSON.parse(r.contextJson || '[]') as { close: number }[];
      const contextClose = ctx.length > 0 ? ctx[ctx.length - 1].close : null;
      if (!contextClose || predicted.length === 0 || actual.length === 0) return;
      // Check first candle direction
      const predDir = predicted[0].close > contextClose;
      const actDir = actual[0].close > contextClose;
      if (predDir === actDir) dirCorrect++;
      dirTotal++;
    } catch { /* skip */ }
  });
  const dirAcc = dirTotal > 0 ? dirCorrect / dirTotal : null;

  const statCard = (label: string, value: string, sub?: string, color = 'text-white') => (
    <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
      <div className="text-xs text-gray-500 uppercase tracking-wider mb-1">{label}</div>
      <div className={`text-2xl font-bold font-mono ${color}`}>{value}</div>
      {sub && <div className="text-xs text-gray-500 mt-1">{sub}</div>}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {statCard('Validated', `${validated.length}`, `of ${records.length} total`, 'text-gray-200')}
        {statCard('Avg MAE', `$${fmt(avgMae)}`, maeRelative ? `≈ ${pct(maeRelative)} of price` : undefined, 'text-amber-400')}
        {statCard('Avg RMSE', `$${fmt(avgRmse)}`, rmseRelative ? `≈ ${pct(rmseRelative)} of price` : undefined, 'text-sky-400')}
        {dirAcc != null
          ? statCard('Direction Acc.', pct(dirAcc), `${dirCorrect}/${dirTotal} first candles`, dirAcc >= 0.5 ? 'text-green-400' : 'text-red-400')
          : statCard('Direction Acc.', '—', undefined, 'text-gray-500')}
      </div>

      {/* Range row */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-900 rounded-lg p-3 border border-gray-800 text-sm">
          <span className="text-gray-500">MAE range: </span>
          <span className="font-mono text-amber-400">${fmt(minMae)}</span>
          <span className="text-gray-600"> – </span>
          <span className="font-mono text-amber-400">${fmt(maxMae)}</span>
        </div>
        <div className="bg-gray-900 rounded-lg p-3 border border-gray-800 text-sm">
          <span className="text-gray-500">RMSE range: </span>
          <span className="font-mono text-sky-400">${fmt(minRmse)}</span>
          <span className="text-gray-600"> – </span>
          <span className="font-mono text-sky-400">${fmt(maxRmse)}</span>
        </div>
      </div>
    </div>
  );
}
