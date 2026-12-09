import type { SessionUser } from "@/lib/api";
import { dayToDate, dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { getTerritoryScope, territoriesUnder } from "@/modules/assignments/scope";
import type { OrgNodeType } from "@/modules/org/schema";
import { decimalToPaisa, paisaToTaka } from "@/lib/money";
import { isUnder, kpis, pathTo, personStatus } from "./rules";
import type { CheckInPoint, DrillRow, Drilldown, LiveTeam, NodeRef, PersonRow } from "./schema";

/**
 * Manager dashboards (docs/ARCHITECTURE.md "Manager dashboards"). Everything is limited to the
 * viewer's territory scope; a drill-down node must be the viewer's managed unit or below it
 * (org:national: any unit).
 */

const NOT_SOLD = ["CANCELLED", "REJECTED"] as const;
const ZERO = BigInt(0);
const paisaOf = decimalToPaisa;

type Node = NodeRef & { parentId: string | null };

const activeOn = (day: Date) => ({
  startDate: { lte: day },
  OR: [{ endDate: null }, { endDate: { gt: day } }],
});

async function orgNodes(): Promise<Node[]> {
  return db.orgNode.findMany({
    where: { deletedAt: null },
    select: { id: true, parentId: true, type: true, code: true, name: true },
    orderBy: { code: "asc" },
  }) as Promise<Node[]>;
}

/** Units the viewer may open: all (national) or the units they manage today. */
async function managedRoots(
  viewer: SessionUser,
): Promise<{ all: true } | { all: false; ids: string[] }> {
  if (can(viewer, PERMS.org.national)) return { all: true };
  const rows = await db.managerAssignment.findMany({
    where: { managerId: viewer.id, ...activeOn(dayToDate(dhakaDate(new Date()))) },
    select: { nodeId: true },
  });
  return { all: false, ids: rows.map((r) => r.nodeId) };
}

const ref = (n: Node): NodeRef => ({ id: n.id, type: n.type, code: n.code, name: n.name });

function requireNode(
  nodes: Node[],
  roots: Awaited<ReturnType<typeof managedRoots>>,
  id: string,
): Node {
  const node = nodes.find((n) => n.id === id);
  // Out of reach and unknown look the same.
  if (!node || (!roots.all && !isUnder(nodes, id, roots.ids)))
    throw new AppError("NOT_FOUND", "Not found");
  return node;
}

type PersonCalc = PersonRow & { orderPaisa: bigint };

function publicRow(p: PersonCalc): PersonRow {
  const row: PersonRow & { orderPaisa?: bigint } = { ...p };
  delete row.orderPaisa;
  return row;
}

/** Field people holding a territory in `territoryIds` (null = all) today, with their day. */
async function teamDay(
  territoryIds: string[] | null,
  day: string,
): Promise<{ people: PersonCalc[]; points: CheckInPoint[] }> {
  const dayDate = dayToDate(day);
  const assignments = await db.territoryAssignment.findMany({
    where: {
      ...activeOn(dayDate),
      ...(territoryIds && { territoryId: { in: territoryIds } }),
      user: { deletedAt: null },
    },
    select: {
      userId: true,
      user: { select: { name: true } },
      territory: { select: { id: true, code: true, name: true } },
    },
  });
  const ids = assignments.map((a) => a.userId);
  if (!ids.length) return { people: [], points: [] };
  const range = { gte: dhakaDayStart(day), lt: dhakaDayEnd(day) };
  const [planItems, visits, leaves, orders] = await Promise.all([
    db.tourPlanItem.findMany({
      where: { date: dayDate, plan: { ownerId: { in: ids }, status: "APPROVED" } },
      select: { id: true, plan: { select: { ownerId: true } } },
    }),
    db.dcr.findMany({
      where: { mpoId: { in: ids }, checkInAt: range },
      select: {
        id: true,
        mpoId: true,
        planItemId: true,
        checkInAt: true,
        checkOutAt: true,
        checkInLat: true,
        checkInLng: true,
        valid: true,
        doctor: { select: { name: true } },
        pharmacy: { select: { name: true } },
      },
      orderBy: { checkInAt: "asc" },
    }),
    db.leaveRequest.findMany({
      where: {
        userId: { in: ids },
        status: "APPROVED",
        startDate: { lte: dayDate },
        endDate: { gte: dayDate },
      },
      select: { userId: true },
    }),
    db.order.groupBy({
      by: ["mpoId"],
      where: { mpoId: { in: ids }, createdAt: range, status: { notIn: [...NOT_SOLD] } },
      _count: { _all: true },
      _sum: { total: true },
    }),
  ]);

  const todaysItems = new Set(planItems.map((p) => p.id));
  const plannedBy = new Map<string, number>();
  for (const p of planItems)
    plannedBy.set(p.plan.ownerId, (plannedBy.get(p.plan.ownerId) ?? 0) + 1);
  const onLeave = new Set(leaves.map((l) => l.userId));
  const ordersBy = new Map(orders.map((o) => [o.mpoId, o]));
  const names = new Map(assignments.map((a) => [a.userId, a.user.name]));

  const people: PersonCalc[] = assignments.map((a) => {
    const mine = visits.filter((v) => v.mpoId === a.userId);
    const done = new Set(
      mine.filter((v) => v.planItemId && todaysItems.has(v.planItemId)).map((v) => v.planItemId),
    );
    const o = ordersBy.get(a.userId);
    const orderPaisa = paisaOf(o?._sum.total);
    const calls = mine.length;
    return {
      id: a.userId,
      name: a.user.name,
      territory: a.territory,
      status: personStatus({
        onLeave: onLeave.has(a.userId),
        calls,
        openVisit: mine.some((v) => !v.checkOutAt),
      }),
      planned: plannedBy.get(a.userId) ?? 0,
      plannedDone: done.size,
      calls,
      valid: mine.filter((v) => v.valid).length,
      unplanned: mine.filter((v) => !v.planItemId).length,
      firstCheckInAt: mine[0]?.checkInAt.toISOString() ?? null,
      lastCheckInAt: mine.at(-1)?.checkInAt.toISOString() ?? null,
      orders: o?._count._all ?? 0,
      orderValue: paisaToTaka(orderPaisa),
      orderPaisa,
    };
  });
  people.sort((x, y) => x.name.localeCompare(y.name));

  const points: CheckInPoint[] = visits.map((v) => ({
    dcrId: v.id,
    mpo: { id: v.mpoId, name: names.get(v.mpoId) ?? "" },
    lat: v.checkInLat,
    lng: v.checkInLng,
    at: v.checkInAt.toISOString(),
    checkOutAt: v.checkOutAt?.toISOString() ?? null,
    place: v.doctor?.name ?? v.pharmacy?.name ?? "",
    kind: v.doctor ? "DOCTOR" : "PHARMACY",
    valid: v.valid,
    planned: Boolean(v.planItemId),
  }));
  return { people, points };
}

/** Territory ids for the view: a drill-down unit, else the viewer's scope (null = all). */
export async function viewTerritories(
  viewer: SessionUser,
  nodeId: string | undefined,
): Promise<{ territoryIds: string[] | null; node: Node | null }> {
  if (!nodeId) {
    const scope = await getTerritoryScope(viewer);
    return { territoryIds: scope.all ? null : scope.territoryIds, node: null };
  }
  const [nodes, roots] = await Promise.all([orgNodes(), managedRoots(viewer)]);
  const node = requireNode(nodes, roots, nodeId);
  return { territoryIds: territoriesUnder(nodes, [node.id]), node };
}

/** Area Manager live view: today's team, check-in points and KPIs. */
export async function liveTeam(viewer: SessionUser, nodeId?: string): Promise<LiveTeam> {
  const day = dhakaDate(new Date());
  const { territoryIds, node } = await viewTerritories(viewer, nodeId);
  const { people, points } = await teamDay(territoryIds, day);
  return {
    day,
    generatedAt: new Date().toISOString(),
    node: node && ref(node),
    kpis: kpis(people),
    people: people.map(publicRow),
    points,
  };
}

/** MPO ids the live stream should react to (same scope as liveTeam). */
export async function liveMpoIds(viewer: SessionUser, nodeId?: string): Promise<Set<string>> {
  const { territoryIds } = await viewTerritories(viewer, nodeId);
  const rows = await db.territoryAssignment.findMany({
    where: {
      ...activeOn(dayToDate(dhakaDate(new Date()))),
      ...(territoryIds && { territoryId: { in: territoryIds } }),
    },
    select: { userId: true },
  });
  return new Set(rows.map((r) => r.userId));
}

const CHILD: Partial<Record<OrgNodeType, true>> = { ZONE: true, REGION: true, AREA: true };

/**
 * National Sales Manager view: one row per unit one level below `nodeId` (top: zones, or the
 * viewer's managed units), with today's KPIs and month-to-date calls and order value.
 */
export async function drilldown(viewer: SessionUser, nodeId?: string): Promise<Drilldown> {
  const day = dhakaDate(new Date());
  const [nodes, roots] = await Promise.all([orgNodes(), managedRoots(viewer)]);
  let node: Node | null = null;
  let children: Node[];
  if (nodeId) {
    node = requireNode(nodes, roots, nodeId);
    children = nodes.filter((n) => n.parentId === node!.id && n.type !== "MARKET");
  } else if (roots.all) {
    children = nodes.filter((n) => !n.parentId);
  } else {
    const mine = nodes.filter((n) => roots.ids.includes(n.id));
    if (mine.length === 1) {
      node = mine[0]!;
      children = nodes.filter((n) => n.parentId === node!.id && n.type !== "MARKET");
    } else children = mine;
  }

  const territoryOf = new Map<string, string[]>();
  for (const c of children) territoryOf.set(c.id, territoriesUnder(nodes, [c.id]));
  const allTerritories = [...new Set([...territoryOf.values()].flat())];
  const monthStart = dhakaDayStart(`${day.slice(0, 7)}-01`);
  const { people } = await teamDay(allTerritories, day);
  const [mtdOrders, mtdCalls] = await Promise.all([
    db.order.groupBy({
      by: ["territoryId"],
      where: {
        territoryId: { in: allTerritories },
        createdAt: { gte: monthStart },
        status: { notIn: [...NOT_SOLD] },
      },
      _sum: { total: true },
    }),
    db.dcr.groupBy({
      by: ["mpoId"],
      where: { mpoId: { in: people.map((p) => p.id) }, checkInAt: { gte: monthStart } },
      _count: { _all: true },
    }),
  ]);
  const orderBy = new Map(mtdOrders.map((o) => [o.territoryId, paisaOf(o._sum.total)]));
  // Month-to-date calls are credited to the territory the MPO holds today.
  const callsBy = new Map(mtdCalls.map((c) => [c.mpoId, c._count._all]));

  const sum = (terrs: string[]) => {
    const set = new Set(terrs);
    const team = people.filter((p) => set.has(p.territory.id));
    const paisa = terrs.reduce((s, t) => s + (orderBy.get(t) ?? ZERO), ZERO);
    return {
      kpis: kpis(team),
      mtdCalls: team.reduce((s, p) => s + (callsBy.get(p.id) ?? 0), 0),
      paisa,
    };
  };

  const rows: DrillRow[] = children.map((c) => {
    const s = sum(territoryOf.get(c.id) ?? []);
    return {
      ...ref(c),
      kpis: s.kpis,
      mtdCalls: s.mtdCalls,
      mtdOrderValue: paisaToTaka(s.paisa),
      canDrill: Boolean(CHILD[c.type]),
    };
  });
  const total = sum(allTerritories);

  let path: NodeRef[] = [];
  if (node) {
    const full = pathTo(nodes, node.id);
    const start = roots.all
      ? 0
      : Math.max(
          0,
          full.findIndex((n) => roots.ids.includes(n.id)),
        );
    path = full.slice(start).map(ref);
  }
  return {
    day,
    node: node && ref(node),
    path,
    rows,
    totals: { ...total.kpis, mtdCalls: total.mtdCalls, mtdOrderValue: paisaToTaka(total.paisa) },
  };
}

/** Zones, regions, areas and territories the viewer may open (filters for reports and the live view). */
export async function reachableUnits(viewer: SessionUser): Promise<NodeRef[]> {
  const [nodes, roots] = await Promise.all([orgNodes(), managedRoots(viewer)]);
  return nodes
    .filter((n) => n.type !== "MARKET" && (roots.all || isUnder(nodes, n.id, roots.ids)))
    .map(ref);
}
