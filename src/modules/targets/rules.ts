/**
 * Target rules. Pure, unit-tested in rules.test.ts. An annual target is split into 12 months by
 * weights (equal weights = even split) with the largest-remainder method on whole paisa / units,
 * so the months always add up to the annual figure exactly. Money never goes through floats.
 */
import { fromPaisa, toPaisa } from "@/modules/orders/rules";

export const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const EVEN_WEIGHTS: readonly number[] = MONTHS.map(() => 1);
/** Weights are entered with at most 2 decimals (e.g. percentages like 8.33). */
export const MAX_WEIGHT = 1000;

/** Weights → whole numbers (×100) so the split is exact integer arithmetic. */
const scaled = (weights: readonly number[]) => weights.map((w) => Math.round(w * 100));

/**
 * Splits a whole number (paisa or units) by weights. Each part gets floor(total × w / W); the
 * leftover units go one each to the largest remainders (ties: earlier month first).
 */
export function splitInteger(total: number, weights: readonly number[]): number[] {
  const w = scaled(weights);
  const sum = w.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("total must be a whole number");
  if (w.length !== 12 || w.some((x) => x < 0) || sum <= 0) throw new Error("invalid weights");
  // BigInt: total (up to 10^14 paisa) × weight would overflow a double's exact range.
  const T = BigInt(total);
  const S = BigInt(sum);
  const parts = w.map((x) => (T * BigInt(x)) / S);
  const rems = w.map((x, i) => ({ i, r: (T * BigInt(x)) % S }));
  let left = Number(T - parts.reduce((a, b) => a + b, BigInt(0)));
  rems.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (const { i } of rems) {
    if (left <= 0) break;
    parts[i] += BigInt(1);
    left -= 1;
  }
  return parts.map(Number);
}

export type MonthSplit = { month: number; value: string; qty: number | null };

export function splitTarget(input: {
  annualValue: string;
  annualQty: number | null;
  weights: readonly number[];
}): MonthSplit[] {
  const values = splitInteger(toPaisa(input.annualValue), input.weights);
  const qtys = input.annualQty === null ? null : splitInteger(input.annualQty, input.weights);
  return MONTHS.map((month, i) => ({
    month,
    value: fromPaisa(values[i]),
    qty: qtys ? qtys[i] : null,
  }));
}

/** Whether the weights are all equal (shown as "even split"). */
export const isEven = (weights: readonly number[]) =>
  weights.length === 12 && weights.every((w) => w === weights[0]) && weights[0] > 0;

/** Achieved ÷ target as a percentage with one decimal; null when the target is zero. */
export function achievementPct(achieved: string, target: string): number | null {
  const t = toPaisa(target);
  if (t === 0) return null;
  return Math.round((toPaisa(achieved) * 1000) / t) / 10;
}

/** Sum of decimal strings, exact. */
export const sumMoney = (values: readonly string[]) =>
  fromPaisa(values.reduce((s, v) => s + toPaisa(v), 0));
