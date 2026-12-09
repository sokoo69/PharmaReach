import type { SessionUser } from "@/lib/api";
import { dayToDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { viewTerritories } from "@/modules/dashboards/service";
import type { ReportParams } from "./schema";

/**
 * What every report runs against: the range and the territories it may read (the viewer's scope,
 * narrowed to `node` when given; null = all, org:national only).
 */
export type ReportContext = {
  viewer: SessionUser;
  from: string;
  to: string;
  /** checkInAt / orderedAt style instants: [start of from, end of to). */
  instants: { gte: Date; lt: Date };
  /** @db.Date columns: [from, to]. */
  days: { gte: Date; lte: Date };
  territoryIds: string[] | null;
};

export async function reportContext(
  viewer: SessionUser,
  params: ReportParams,
): Promise<ReportContext> {
  const { territoryIds } = await viewTerritories(viewer, params.node);
  return {
    viewer,
    from: params.from,
    to: params.to,
    instants: { gte: dhakaDayStart(params.from), lt: dhakaDayEnd(params.to) },
    days: { gte: dayToDate(params.from), lte: dayToDate(params.to) },
    territoryIds,
  };
}

export const territoryFilter = (ctx: ReportContext) =>
  ctx.territoryIds ? { territoryId: { in: ctx.territoryIds } } : {};

export type Holder = {
  id: string;
  name: string;
  territory: { id: string; code: string; name: string };
  area: string | null;
};

/**
 * Field people who held a territory in scope at any time in the range, with the latest such
 * territory. MPO-level reports count their whole activity in the range.
 */
export async function holders(ctx: ReportContext): Promise<Holder[]> {
  const rows = await db.territoryAssignment.findMany({
    where: {
      startDate: { lte: ctx.days.lte },
      OR: [{ endDate: null }, { endDate: { gt: ctx.days.gte } }],
      ...territoryFilter(ctx),
    },
    select: {
      userId: true,
      user: { select: { name: true } },
      territory: {
        select: { id: true, code: true, name: true, parent: { select: { code: true } } },
      },
    },
    orderBy: { startDate: "asc" },
  });
  const by = new Map<string, Holder>();
  for (const r of rows)
    by.set(r.userId, {
      id: r.userId,
      name: r.user.name,
      territory: { id: r.territory.id, code: r.territory.code, name: r.territory.name },
      area: r.territory.parent?.code ?? null,
    });
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Territories in scope (master data, not deleted) with their area code. */
export async function territories(ctx: ReportContext) {
  return db.orgNode.findMany({
    where: {
      type: "TERRITORY",
      deletedAt: null,
      ...(ctx.territoryIds && { id: { in: ctx.territoryIds } }),
    },
    select: { id: true, code: true, name: true, parent: { select: { code: true } } },
    orderBy: { code: "asc" },
  });
}
