/**
 * Pharmacy order rules. Pure, shared by the phone (offline estimate) and the server (the real
 * figures); unit-tested in rules.test.ts. Money is exact: decimal strings are converted to whole
 * paisa (integers), never floats.
 */

export const MAX_ORDER_LINES = 100;
export const MAX_LINE_QTY = 100_000;

/** "12.5" | "12.50" | "1200" → paisa. Throws on anything else (inputs are validated first). */
export function toPaisa(amount: string): number {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) throw new Error(`Not an amount: ${amount}`);
  const paisa = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -paisa : paisa;
}

/** paisa → "1234.50". */
export function fromPaisa(paisa: number): string {
  const sign = paisa < 0 ? "-" : "";
  const abs = Math.abs(paisa);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export type PricedLine = { price: string; qty: number };

export const lineTotal = (l: PricedLine): string => fromPaisa(toPaisa(l.price) * l.qty);

export const orderTotal = (lines: readonly PricedLine[]): string =>
  fromPaisa(lines.reduce((n, l) => n + toPaisa(l.price) * l.qty, 0));

export type CreditView = {
  /** creditLimit − due (can be negative when already over). */
  available: string;
  /** due + this order > limit. */
  overLimit: boolean;
};

export function creditView(input: { creditLimit: string; due: string; total: string }): CreditView {
  const available = toPaisa(input.creditLimit) - toPaisa(input.due);
  return { available: fromPaisa(available), overLimit: toPaisa(input.total) > available };
}

/** Over the limit is still taken (the MPO may be offline), but held for approval. */
export const initialStatus = (overLimit: boolean): "PENDING" | "CREDIT_HOLD" =>
  overLimit ? "CREDIT_HOLD" : "PENDING";

/** Only ACTIVE pharmacies can order; INACTIVE and BLOCKED cannot. */
export const canOrder = (status: string): boolean => status === "ACTIVE";

/**
 * The depot serving a territory: the coverage of the nearest org unit at or above it (territory,
 * then area, region, zone). null when nothing up the tree is mapped.
 */
export function resolveDepot(
  nodes: readonly { id: string; parentId: string | null }[],
  coverage: ReadonlyMap<string, string>,
  territoryId: string,
): string | null {
  const parent = new Map(nodes.map((n) => [n.id, n.parentId]));
  const seen = new Set<string>();
  let current: string | null = territoryId;
  while (current && !seen.has(current)) {
    const depot = coverage.get(current);
    if (depot) return depot;
    seen.add(current);
    current = parent.get(current) ?? null;
  }
  return null;
}

/* ---------- Depot processing ---------- */

export type OrderAction = "approve" | "reject" | "dispatch" | "deliver";

/** Which statuses each action may start from, and where it leads. */
export const TRANSITIONS: Record<OrderAction, { from: readonly string[]; to: string }> = {
  approve: { from: ["PENDING", "CREDIT_HOLD"], to: "CONFIRMED" },
  reject: { from: ["PENDING", "CREDIT_HOLD", "CONFIRMED"], to: "REJECTED" },
  dispatch: { from: ["CONFIRMED"], to: "DISPATCHED" },
  deliver: { from: ["DISPATCHED"], to: "DELIVERED" },
};

export const canDo = (action: OrderAction, status: string): boolean =>
  TRANSITIONS[action].from.includes(status);

export type ApprovalCheck =
  { ok: true; overLimit: boolean } | { ok: false; reason: "over_credit_limit"; available: string };

/**
 * Credit check at approval, with today's figures: the pharmacy's due, plus orders already approved
 * or on the way (not yet in the due), plus this order, must fit the credit limit. Over the limit
 * only someone allowed to manage credit (pharmacy:credit) may approve, as an override.
 */
export function checkApproval(input: {
  creditLimit: string;
  due: string;
  /** Totals of the pharmacy's other CONFIRMED / DISPATCHED orders. */
  openApproved: string;
  total: string;
  canOverride: boolean;
}): ApprovalCheck {
  const available = toPaisa(input.creditLimit) - toPaisa(input.due) - toPaisa(input.openApproved);
  const overLimit = toPaisa(input.total) > available;
  if (overLimit && !input.canOverride) {
    return { ok: false, reason: "over_credit_limit", available: fromPaisa(available) };
  }
  return { ok: true, overLimit };
}

export type StockLot = { id: string; productId: string; expiry: string; qty: number };
export type Pick = { orderItemId: string; stockItemId: string; qty: number };
export type Allocation =
  | { ok: true; picks: Pick[] }
  | { ok: false; short: { productId: string; need: number; have: number }[] };

/**
 * First-expiry-first-out: each line takes from the batch that expires soonest, then the next.
 * Expired batches (expiry day included) and empty ones are never used. All or nothing: any line
 * short of stock fails the whole order (the depot decides; nothing partial is shipped).
 */
export function allocateFefo(
  lines: readonly { orderItemId: string; productId: string; qty: number }[],
  stock: readonly StockLot[],
  today: string,
): Allocation {
  const usable = stock
    .filter((s) => s.qty > 0 && s.expiry > today)
    .sort((a, b) => a.expiry.localeCompare(b.expiry) || a.id.localeCompare(b.id));
  const picks: Pick[] = [];
  const short: { productId: string; need: number; have: number }[] = [];
  for (const line of lines) {
    const lots = usable.filter((s) => s.productId === line.productId);
    let left = line.qty;
    for (const lot of lots) {
      if (!left) break;
      const take = Math.min(left, lot.qty);
      picks.push({ orderItemId: line.orderItemId, stockItemId: lot.id, qty: take });
      left -= take;
    }
    if (left > 0) {
      short.push({
        productId: line.productId,
        need: line.qty,
        have: lots.reduce((n, l) => n + l.qty, 0),
      });
    }
  }
  return short.length ? { ok: false, short } : { ok: true, picks };
}
