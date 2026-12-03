/**
 * Depot stock rules. Pure; unit-tested in rules.test.ts.
 */
import { addDays } from "@/lib/dates";

export const NEAR_EXPIRY_DAYS = 90;
export const MAX_STOCK_QTY = 10_000_000;

export const STOCK_STATES = ["ok", "near_expiry", "expired", "out_of_stock"] as const;
export type StockState = (typeof STOCK_STATES)[number];

/** Expiry day itself counts as expired (nothing is sold that day). */
export function stockState(expiry: string, qty: number, today: string): StockState {
  if (qty <= 0) return "out_of_stock";
  if (expiry <= today) return "expired";
  if (expiry <= addDays(today, NEAR_EXPIRY_DAYS)) return "near_expiry";
  return "ok";
}

export type ReceiveCheck =
  { ok: true } | { ok: false; reason: "batch_expired" | "expiry_mismatch" | "too_much" };

/**
 * A receipt adds to the batch line of that depot+product. The batch must not be expired, and an
 * existing line must have the same expiry (one batch number = one expiry date).
 */
export function checkReceive(input: {
  qty: number;
  expiry: string;
  today: string;
  existing: { expiry: string; qty: number } | null;
}): ReceiveCheck {
  if (input.expiry <= input.today) return { ok: false, reason: "batch_expired" };
  if (input.existing && input.existing.expiry !== input.expiry) {
    return { ok: false, reason: "expiry_mismatch" };
  }
  if ((input.existing?.qty ?? 0) + input.qty > MAX_STOCK_QTY)
    return { ok: false, reason: "too_much" };
  return { ok: true };
}

export type AdjustCheck =
  { ok: true; next: number } | { ok: false; reason: "below_zero" | "too_much" };

/** An adjustment is a signed change; stock can never go below zero. */
export function checkAdjust(current: number, delta: number): AdjustCheck {
  const next = current + delta;
  if (next < 0) return { ok: false, reason: "below_zero" };
  if (next > MAX_STOCK_QTY) return { ok: false, reason: "too_much" };
  return { ok: true, next };
}
