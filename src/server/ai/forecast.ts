/**
 * Monthly sales forecast of one territory: the average of the last months with the season taken
 * out, then put back for the months ahead. Pure and unit-tested; no LLM. Amounts are paisa (BigInt)
 * and seasonal factors are millionths, so no float touches money.
 */
export const HORIZON = 3;
/** Months averaged for the level. */
const LEVEL_MONTHS = 3;
/** Fewer months of sales than this: no forecast. */
export const MIN_MONTHS = 3;
/** The season of every calendar month needs two full years. */
export const SEASON_MONTHS = 24;
/** Forecasts of past months checked against what was sold. */
const TESTS = 6;
const MIN_TESTS = 3;

const ONE = BigInt(1_000_000);
const ZERO = BigInt(0);
/** A month that hardly sells must not blow up the level. */
const MIN_FACTOR = ONE / BigInt(5);

export type Forecast = {
  /** The month after the last one, and the two after it. */
  next: bigint[];
  seasonal: boolean;
  /** How far off the same method was on recent months, in % of their sales; null = too few. */
  errorPct: number | null;
};

const divide = (a: bigint, b: bigint): bigint => {
  // Half up, also for negative months (returns above sales).
  const twice = a * BigInt(2) + (a < ZERO ? -b : b);
  return twice / (b * BigInt(2));
};
const sum = (xs: readonly bigint[]) => xs.reduce((s, x) => s + x, ZERO);

/**
 * Factor of each month (index modulo 12 = its place in `sales`): its sales against the average of
 * the year around it, so growth is not taken for season. Null without two years.
 */
function seasonOf(sales: readonly bigint[]): bigint[] | null {
  if (sales.length < SEASON_MONTHS) return null;
  const ratios: bigint[][] = Array.from({ length: 12 }, () => []);
  for (let i = 6; i + 6 < sales.length; i++) {
    // Twelve months centred on i: the two outer ones count half.
    const around = sales[i - 6]! + sales[i + 6]! + BigInt(2) * sum(sales.slice(i - 5, i + 6));
    if (around > ZERO) ratios[i % 12]!.push(divide(sales[i]! * BigInt(24) * ONE, around));
  }
  if (ratios.some((r) => !r.length)) return null;
  const raw = ratios.map((r) => {
    const mean = divide(sum(r), BigInt(r.length));
    return mean < MIN_FACTOR ? MIN_FACTOR : mean;
  });
  // The twelve factors average 1, so that the season moves sales between months only.
  const total = sum(raw);
  return raw.map((f) => divide(f * BigInt(12) * ONE, total));
}

function project(sales: readonly bigint[], months: number): { next: bigint[]; seasonal: boolean } {
  const season = seasonOf(sales);
  const factor = (i: number) => (season ? season[i % 12]! : ONE);
  const n = sales.length;
  const recent = sales.slice(-LEVEL_MONTHS);
  const level = divide(
    sum(recent.map((v, k) => divide(v * ONE, factor(n - recent.length + k)))),
    BigInt(recent.length),
  );
  const next = Array.from({ length: months }, (_, h) => {
    const v = divide(level * factor(n + h), ONE);
    return v < ZERO ? ZERO : v;
  });
  return { next, seasonal: season !== null };
}

/** `history`: sales per complete month, oldest first, no gaps. Null = too little to go by. */
export function forecastSales(history: readonly bigint[]): Forecast | null {
  const first = history.findIndex((v) => v !== ZERO);
  const sales = first < 0 ? [] : history.slice(first);
  if (sales.length < MIN_MONTHS) return null;

  const tests = Math.min(TESTS, sales.length - MIN_MONTHS);
  let off = ZERO;
  let sold = ZERO;
  for (let i = sales.length - tests; i < sales.length; i++) {
    const diff = sales[i]! - project(sales.slice(0, i), 1).next[0]!;
    off += diff < ZERO ? -diff : diff;
    sold += sales[i]!;
  }
  return {
    ...project(sales, HORIZON),
    errorPct: tests >= MIN_TESTS && sold > ZERO ? Number(divide(off * BigInt(100), sold)) : null,
  };
}
