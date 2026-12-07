/**
 * Which depot stock alerts are true today. Pure; unit-tested in rules.test.ts.
 * - LOW_STOCK: per depot + product the depot carries (has a batch line), in-date units < threshold.
 * - NEAR_EXPIRY: a batch with stock expiring within `nearExpiryDays` (not yet expired).
 * - EXPIRED: a batch with stock on or past its expiry day.
 * Each alert has a stable key, so the daily job raises it once and resolves it when it clears.
 */
import { addDays } from "@/lib/dates";

export type StockLine = {
  id: string;
  depotId: string;
  productId: string;
  /** Dhaka day "YYYY-MM-DD". */
  expiry: string;
  qty: number;
};
export type AlertKind = "LOW_STOCK" | "NEAR_EXPIRY" | "EXPIRED";
export type WantedAlert = {
  key: string;
  kind: AlertKind;
  depotId: string;
  productId: string;
  stockItemId: string | null;
  qty: number;
  /** LOW_STOCK: the threshold; expiry kinds: days to expiry (≤ 0 when expired). */
  threshold: number;
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function wantedAlerts(
  lines: readonly StockLine[],
  opts: { today: string; lowStockUnits: number; nearExpiryDays: number },
): WantedAlert[] {
  const out: WantedAlert[] = [];
  const nearLimit = addDays(opts.today, opts.nearExpiryDays);
  const usable = new Map<string, { depotId: string; productId: string; qty: number }>();
  for (const l of lines) {
    const k = `${l.depotId}:${l.productId}`;
    const cur = usable.get(k) ?? { depotId: l.depotId, productId: l.productId, qty: 0 };
    const expired = l.expiry <= opts.today;
    if (!expired) cur.qty += l.qty;
    usable.set(k, cur);
    if (l.qty <= 0) continue;
    if (expired || l.expiry <= nearLimit) {
      const kind = expired ? "EXPIRED" : "NEAR_EXPIRY";
      out.push({
        key: `${kind}:${l.id}`,
        kind,
        depotId: l.depotId,
        productId: l.productId,
        stockItemId: l.id,
        qty: l.qty,
        threshold: daysBetween(opts.today, l.expiry),
      });
    }
  }
  if (opts.lowStockUnits > 0) {
    for (const u of usable.values()) {
      if (u.qty < opts.lowStockUnits) {
        out.push({
          key: `LOW_STOCK:${u.depotId}:${u.productId}`,
          kind: "LOW_STOCK",
          depotId: u.depotId,
          productId: u.productId,
          stockItemId: null,
          qty: u.qty,
          threshold: opts.lowStockUnits,
        });
      }
    }
  }
  return out;
}
