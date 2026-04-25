// Shared TypeScript types used across the trading agent

export interface OhlcvCandle {
  open_time: number;   // Unix ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PredictRequest {
  candles: OhlcvCandle[];
  num_predictions: number;
}

export interface PredictResponse {
  predicted_candles: OhlcvCandle[];
  model_name: string;
  device: string;
}

export interface ValidationResult {
  mae: number;
  rmse: number;
}
