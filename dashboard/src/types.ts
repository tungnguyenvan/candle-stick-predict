export interface OhlcvCandle {
  open_time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PredictionRecord {
  id: number;
  createdAt: string;
  contextEndTime: string; // BigInt serialised as string
  contextJson: string;
  predictedJson: string;
  actualJson: string | null;
  mae: number | null;
  rmse: number | null;
  validated: boolean;
}
