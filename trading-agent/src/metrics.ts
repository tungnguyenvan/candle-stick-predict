import type { OhlcvCandle, ValidationResult } from './types';

/**
 * Calculate Mean Absolute Error and Root Mean Squared Error
 * comparing predicted close prices to actual close prices.
 */
export function computeErrors(
  predicted: OhlcvCandle[],
  actual: OhlcvCandle[],
): ValidationResult {
  const len = Math.min(predicted.length, actual.length);
  if (len === 0) return { mae: 0, rmse: 0 };

  let sumAbs = 0;
  let sumSq = 0;

  for (let i = 0; i < len; i++) {
    const diff = predicted[i].close - actual[i].close;
    sumAbs += Math.abs(diff);
    sumSq += diff * diff;
  }

  return {
    mae: sumAbs / len,
    rmse: Math.sqrt(sumSq / len),
  };
}
