import { paisaToTaka } from "@/lib/money";

/** n / d × 100 with `digits` decimals; null when d is 0. Works on numbers and bigint (paisa). */
export function pct(n: number | bigint, d: number | bigint, digits = 1): number | null {
  const den = Number(d);
  if (!den) return null;
  const f = 10 ** digits;
  return Math.round((Number(n) / den) * 100 * f) / f;
}

/** n / d with one decimal; null when d is 0. */
export function ratio(n: number, d: number): number | null {
  return d ? Math.round((n / d) * 10) / 10 : null;
}

const DAY_MS = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Months (YYYY-MM) the inclusive range touches, with how many of their days are inside it. */
export function monthsIn(from: string, to: string): { month: string; days: number; of: number }[] {
  const out: { month: string; days: number; of: number }[] = [];
  let month = from.slice(0, 7);
  const last = to.slice(0, 7);
  while (month <= last) {
    const of = daysInMonth(month);
    const start = month === from.slice(0, 7) ? from : `${month}-01`;
    const end = month === last ? to : `${month}-${String(of).padStart(2, "0")}`;
    out.push({ month, days: (utc(end) - utc(start)) / DAY_MS + 1, of });
    const [y, m] = month.split("-").map(Number) as [number, number];
    month = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  return out;
}

/**
 * Target for a date range: each month's target × (days of the month in range / days in month),
 * in paisa, rounded half up per month.
 */
export function proratedTarget(
  monthly: ReadonlyMap<string, bigint>,
  from: string,
  to: string,
): bigint {
  let total = BigInt(0);
  for (const { month, days, of } of monthsIn(from, to)) {
    const t = monthly.get(month);
    if (!t) continue;
    const num = t * BigInt(days) * BigInt(2) + BigInt(of);
    total += num / (BigInt(of) * BigInt(2));
  }
  return total;
}

/** Money cell from paisa. */
export const money = (paisa: bigint) => paisaToTaka(paisa);
