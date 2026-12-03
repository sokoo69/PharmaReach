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
