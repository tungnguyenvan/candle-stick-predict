import type { PredictionRecord } from './types';

const BASE = '/api';

export async function fetchPredictions(limit = 20): Promise<PredictionRecord[]> {
  const res = await fetch(`${BASE}/predictions?limit=${limit}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<PredictionRecord[]>;
}

/** Load older records whose contextEndTime < before (ms) */
export async function fetchPredictionsBefore(before: number, limit = 50): Promise<PredictionRecord[]> {
  const res = await fetch(`${BASE}/predictions?limit=${limit}&before=${before}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<PredictionRecord[]>;
}
