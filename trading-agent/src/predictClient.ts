import axios, { AxiosError } from 'axios';
import type { OhlcvCandle, PredictRequest, PredictResponse } from './types';

const PREDICT_ENGINE_URL = process.env.PREDICT_ENGINE_URL ?? 'http://localhost:8000';
const TIMEOUT_MS = 60_000; // 60 s – model inference can be slow on first call

export async function getPrediction(
  candles: OhlcvCandle[],
  numPredictions = 10,
): Promise<PredictResponse> {
  const payload: PredictRequest = { candles, num_predictions: numPredictions };

  try {
    const response = await axios.post<PredictResponse>(
      `${PREDICT_ENGINE_URL}/predict`,
      payload,
      { timeout: TIMEOUT_MS },
    );
    return response.data;
  } catch (err) {
    if (err instanceof AxiosError) {
      const msg = err.response?.data?.detail ?? err.message;
      throw new Error(`Predict engine error: ${msg}`);
    }
    throw err;
  }
}
