import type { DayCounts, Kpis, PersonRow, PersonStatus } from "./schema";

/** n / d as a percentage with 1 decimal; null when d = 0. */
export function pct(n: number, d: number): number | null {
  return d > 0 ? Math.round((n / d) * 1000) / 10 : null;
}

export function personStatus(input: {
  onLeave: boolean;
  calls: number;
  openVisit: boolean;
}): PersonStatus {
  if (input.openVisit) return "IN_VISIT";
  if (input.calls > 0) return "ACTIVE";
  return input.onLeave ? "ON_LEAVE" : "NOT_STARTED";
}

type KpiInput = Pick<PersonRow, keyof DayCounts | "status" | "unplanned" | "orders"> & {
  /** Order value in paisa. */
  orderPaisa: bigint;
};

/** Team KPIs from person rows. Order value is summed in paisa and returned as taka (string). */
export function kpis(rows: readonly KpiInput[]): Kpis {
  let planned = 0;
  let plannedDone = 0;
  let calls = 0;
  let valid = 0;
  let unplanned = 0;
  let active = 0;
  let onLeave = 0;
  let ordersToday = 0;
  let paisa = BigInt(0);
  for (const r of rows) {
    planned += r.planned;
    plannedDone += r.plannedDone;
    calls += r.calls;
    valid += r.valid;
    unplanned += r.unplanned;
    ordersToday += r.orders;
    paisa += r.orderPaisa;
    if (r.status === "ACTIVE" || r.status === "IN_VISIT") active += 1;
    else if (r.status === "ON_LEAVE") onLeave += 1;
  }
  return {
    people: rows.length,
    active,
    onLeave,
    notStarted: rows.length - active - onLeave,
    planned,
    plannedDone,
    calls,
    valid,
    unplanned,
    planPct: pct(plannedDone, planned),
    validPct: pct(valid, calls),
    avgCalls: active > 0 ? Math.round((calls / active) * 10) / 10 : null,
    ordersToday,
    orderValueToday: paisaToTaka(paisa),
  };
}

export function paisaToTaka(paisa: bigint): string {
  const neg = paisa < BigInt(0);
  const abs = neg ? -paisa : paisa;
  const hundred = BigInt(100);
  const cents = String(abs % hundred).padStart(2, "0");
  return `${neg ? "-" : ""}${abs / hundred}.${cents}`;
}

type Tree = { id: string; parentId: string | null };

/** Ancestors of `id` (root first) followed by the node itself. Stops on cycles. */
export function pathTo<T extends Tree>(nodes: readonly T[], id: string): T[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: T[] = [];
  const seen = new Set<string>();
  let cur = byId.get(id);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
}

/** Is `id` one of `roots` or below one of them? */
export function isUnder(nodes: readonly Tree[], id: string, roots: readonly string[]): boolean {
  return pathTo(nodes, id).some((n) => roots.includes(n.id));
}
