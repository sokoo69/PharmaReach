/**
 * Return claim rules. Pure; unit-tested in rules.test.ts. Money in whole paisa (never float).
 */
import { fromPaisa, toPaisa } from "@/modules/orders/rules";

export const RETURN_CONDITIONS = ["GOOD", "DAMAGED", "EXPIRED"] as const;
export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];
export const MAX_RETURN_LINES = 50;

/** GOOD goods go back on the depot shelf; damaged or expired ones are written off. */
export const restocks = (condition: ReturnCondition): boolean => condition === "GOOD";

export type ReturnLineCheck =
  { ok: true } | { ok: false; reason: "good_but_expired" | "expired_not_expired" };

/** Condition must match the date: "GOOD" stock cannot be past expiry, "EXPIRED" stock must be. */
export function checkLine(line: { condition: ReturnCondition; expiry: string }, today: string) {
  const expired = line.expiry <= today; // the expiry day itself counts as expired
  if (line.condition === "GOOD" && expired)
    return { ok: false, reason: "good_but_expired" } as const;
  if (line.condition === "EXPIRED" && !expired)
    return { ok: false, reason: "expired_not_expired" } as const;
  return { ok: true } as const;
}

export const lineAmount = (unitPrice: string, qty: number): string =>
  fromPaisa(toPaisa(unitPrice) * qty);

export const claimAmount = (lines: readonly { unitPrice: string; qty: number }[]): string =>
  fromPaisa(lines.reduce((n, l) => n + toPaisa(l.unitPrice) * l.qty, 0));

/**
 * Against an order: per product, qty already claimed (pending or approved) plus this claim must
 * not exceed what the order delivered. Returns the first product over, or null.
 */
export function overReturned(
  ordered: ReadonlyMap<string, number>,
  claimed: ReadonlyMap<string, number>,
  lines: readonly { productId: string; qty: number }[],
): { productId: string; left: number } | null {
  const want = new Map<string, number>();
  for (const l of lines) want.set(l.productId, (want.get(l.productId) ?? 0) + l.qty);
  for (const [productId, qty] of want) {
    const left = (ordered.get(productId) ?? 0) - (claimed.get(productId) ?? 0);
    if (qty > left) return { productId, left: Math.max(0, left) };
  }
  return null;
}
