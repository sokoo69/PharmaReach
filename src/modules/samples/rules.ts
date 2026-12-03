/**
 * Sample stock arithmetic. Ledger qty is the signed change to the MPO's stock:
 * ALLOCATE +, ISSUE −, RETURN −, ADJUST ±. Pure; unit-tested in rules.test.ts.
 */
import { addDays } from "@/lib/dates";

export type LedgerEntry = { type: "ALLOCATE" | "ISSUE" | "RETURN" | "ADJUST"; qty: number };

/** What an MPO holds of a batch. */
export const mpoStock = (entries: readonly LedgerEntry[]): number =>
  entries.reduce((n, e) => n + e.qty, 0);

/** Units of a batch currently with MPOs: allocations out minus returns in. */
export const batchOut = (entries: readonly LedgerEntry[]): number =>
  entries
    .filter((e) => e.type === "ALLOCATE" || e.type === "RETURN")
    .reduce((n, e) => n + e.qty, 0);

/** Central stock still available to allocate. */
export const batchAvailable = (qtyReceived: number, entries: readonly LedgerEntry[]): number =>
  qtyReceived - batchOut(entries);

export const NEAR_EXPIRY_DAYS = 60;

/** Expired on or before `today` (expiry day itself counts as expired: nothing goes out that day). */
export const isExpired = (expiry: string, today: string): boolean => expiry <= today;
export const isNearExpiry = (expiry: string, today: string): boolean =>
  !isExpired(expiry, today) && expiry <= addDays(today, NEAR_EXPIRY_DAYS);

export type AllocationCheck =
  { ok: true } | { ok: false; reason: "batch_expired" | "insufficient_stock" | "month_closed" };

/**
 * Can `qty` of this batch be allocated for `month`? The batch must not be expired, the month must be
 * open (current or the next two), and central stock must cover it.
 */
export function checkAllocation(input: {
  qty: number;
  month: string;
  openMonths: readonly string[];
  expiry: string;
  today: string;
  available: number;
}): AllocationCheck {
  if (!input.openMonths.includes(input.month)) return { ok: false, reason: "month_closed" };
  if (isExpired(input.expiry, input.today)) return { ok: false, reason: "batch_expired" };
  if (input.qty > input.available) return { ok: false, reason: "insufficient_stock" };
  return { ok: true };
}
