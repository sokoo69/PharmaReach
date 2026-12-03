/**
 * Monthly count and misuse-alert rules. Pure; unit-tested in reconcile-rules.test.ts.
 */

export type CountedLine = { batchId: string; counted: number };
export type CountLine = { systemQty: number; countedQty: number };

export type CountCheck =
  { ok: true } | { ok: false; reason: "count_incomplete" | "unknown_batch"; batchId: string };

/**
 * A count must cover every batch the MPO holds by the ledger (non-zero), and only those: a batch
 * the ledger does not know they hold cannot be counted into stock.
 */
export function checkCount(
  held: ReadonlyMap<string, number>,
  lines: readonly CountedLine[],
): CountCheck {
  const given = new Set(lines.map((l) => l.batchId));
  for (const l of lines) {
    if (!held.has(l.batchId)) return { ok: false, reason: "unknown_batch", batchId: l.batchId };
  }
  for (const batchId of held.keys()) {
    if (!given.has(batchId)) return { ok: false, reason: "count_incomplete", batchId };
  }
  return { ok: true };
}

/** counted − system: positive means more in hand than the ledger says. */
export const lineDiff = (l: CountLine): number => l.countedQty - l.systemQty;

/** Total units off, in either direction (a +3 and a −3 do not cancel out). */
export const totalMismatch = (lines: readonly CountLine[]): number =>
  lines.reduce((n, l) => n + Math.abs(lineDiff(l)), 0);

/** STOCK_MISMATCH when the count is off by `units` or more. */
export const isStockMismatch = (lines: readonly CountLine[], units: number): boolean =>
  totalMismatch(lines) >= units;

/** Month total at which a doctor raises DOCTOR_EXCESS: `pct`% of the limit, at least 1. */
export const doctorAlertThreshold = (monthlyLimit: number, pct: number): number =>
  Math.max(1, Math.ceil((monthlyLimit * pct) / 100));

/** No alert when samples are switched off (limit 0): nothing can be issued then. */
export const isDoctorExcess = (monthTotal: number, monthlyLimit: number, pct: number): boolean =>
  monthlyLimit > 0 && monthTotal >= doctorAlertThreshold(monthlyLimit, pct);
