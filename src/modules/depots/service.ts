import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import type { DepotData, DepotDto, DepotOptions, DepotStaff } from "./schema";
import type { z } from "zod";
import type { coverageInputSchema } from "./schema";
import { depotInScope, getDepotScope } from "./scope";

const todayDate = () => dayToDate(dhakaDate(new Date()));
const activeOn = (d: Date) => ({
  startDate: { lte: d },
  OR: [{ endDate: null }, { endDate: { gt: d } }],
});

const select = {
  id: true,
  code: true,
  name: true,
  address: true,
  phone: true,
  _count: { select: { distributors: { where: { deletedAt: null } } } },
  coverage: {
    select: { node: { select: { id: true, code: true, name: true, type: true } } },
    orderBy: { node: { name: "asc" } },
  },
} satisfies Prisma.DepotSelect;
type Row = Prisma.DepotGetPayload<{ select: typeof select }>;

async function withStaff(rows: Row[]): Promise<DepotDto[]> {
  const assignments = await db.depotAssignment.findMany({
    where: { depotId: { in: rows.map((r) => r.id) }, ...activeOn(todayDate()) },
    select: {
      id: true,
      depotId: true,
      startDate: true,
      endDate: true,
      user: { select: { id: true, name: true, phone: true } },
    },
    orderBy: { startDate: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    address: r.address,
    phone: r.phone,
    distributorCount: r._count.distributors,
    coverage: r.coverage.map((c) => c.node),
    staff: assignments
      .filter((a) => a.depotId === r.id)
      .map((a): DepotStaff => ({
        assignmentId: a.id,
        user: a.user,
        startDate: dateToDay(a.startDate),
        endDate: a.endDate ? dateToDay(a.endDate) : null,
      })),
  }));
}

/** Depots the user may see (Depot Manager: own depot only). */
export async function listDepots(user: SessionUser, q?: string): Promise<DepotDto[]> {
  const scope = await getDepotScope(user);
  const rows = await db.depot.findMany({
    where: {
      deletedAt: null,
      ...(!scope.all && { id: { in: scope.depotIds } }),
      ...(q && {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
        ],
      }),
    },
    select,
    orderBy: { code: "asc" },
  });
  return withStaff(rows);
}

/** Out-of-scope depots read as not found. */
export async function getDepot(user: SessionUser, id: string): Promise<DepotDto> {
  const scope = await getDepotScope(user);
  const row = depotInScope(scope, id)
    ? await db.depot.findFirst({ where: { id, deletedAt: null }, select })
    : null;
  if (!row) throw new AppError("NOT_FOUND", "Depot not found");
  return (await withStaff([row]))[0];
}

function duplicate(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    throw new AppError("CONFLICT", "This code is already used", {
      reason: "code_taken",
      field: "code",
    });
  }
  throw err;
}

const snapshot = (d: DepotDto) => ({
  code: d.code,
  name: d.name,
  address: d.address,
  phone: d.phone,
});

export async function createDepot(
  actor: SessionUser,
  data: DepotData,
  meta: RequestMeta,
): Promise<DepotDto> {
  const row = await db.depot.create({ data, select }).catch(duplicate);
  const dto = (await withStaff([row]))[0];
  await audit(actor, meta, {
    entity: "Depot",
    entityId: row.id,
    action: "depot.create",
    after: snapshot(dto),
  });
  return dto;
}

export async function updateDepot(
  actor: SessionUser,
  id: string,
  data: DepotData,
  meta: RequestMeta,
): Promise<DepotDto> {
  const before = await getDepot(actor, id);
  const row = await db.depot.update({ where: { id }, data, select }).catch(duplicate);
  const after = (await withStaff([row]))[0];
  await audit(actor, meta, {
    entity: "Depot",
    entityId: id,
    action: "depot.update",
    before: snapshot(before),
    after: snapshot(after),
  });
  return after;
}

/** Soft delete; refused while the depot holds stock or serves active distributors. */
export async function deleteDepot(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const before = await getDepot(actor, id);
  const [stock, distributors] = await Promise.all([
    db.stockItem.count({ where: { depotId: id, qty: { gt: 0 } } }),
    db.distributor.count({ where: { depotId: id, deletedAt: null, status: "ACTIVE" } }),
  ]);
  if (stock || distributors) {
    throw new AppError("CONFLICT", "The depot still has stock or active distributors", {
      reason: "depot_in_use",
    });
  }
  await db.$transaction(async (tx) => {
    await tx.depot.update({ where: { id }, data: { deletedAt: new Date() } });
    // Its org units become free for another depot.
    await tx.depotCoverage.deleteMany({ where: { depotId: id } });
    // Close staff assignments from today (history is kept).
    await tx.depotAssignment.updateMany({
      where: { depotId: id, endDate: null },
      data: { endDate: todayDate() },
    });
  });
  await audit(actor, meta, {
    entity: "Depot",
    entityId: id,
    action: "depot.delete",
    before: snapshot(before),
  });
}

/**
 * Assign a user to a depot from `startDate`. Effective-dated: the user's open assignment (if any)
 * is closed at startDate and a new row is inserted; nothing is overwritten. Locks the user row so
 * two assignments at once cannot both stay open.
 */
export async function assignToDepot(
  actor: SessionUser,
  depotId: string,
  input: { userId: string; startDate: string },
  meta: RequestMeta,
): Promise<DepotDto> {
  await getDepot(actor, depotId);
  const person = await db.user.findFirst({
    where: { id: input.userId, deletedAt: null, status: "ACTIVE" },
    select: { id: true },
  });
  if (!person) throw new AppError("VALIDATION", "Choose a person", { field: "userId" });
  const start = dayToDate(input.startDate);
  const closed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const open = await tx.depotAssignment.findFirst({
      where: { userId: input.userId, endDate: null },
      select: { id: true, depotId: true, startDate: true },
    });
    if (open?.depotId === depotId) {
      throw new AppError("CONFLICT", "Already assigned to this depot", {
        reason: "already_assigned",
      });
    }
    if (open && open.startDate >= start) {
      throw new AppError("VALIDATION", "Start date must be after the current assignment began", {
        reason: "start_before_current",
        field: "startDate",
      });
    }
    if (open) await tx.depotAssignment.update({ where: { id: open.id }, data: { endDate: start } });
    await tx.depotAssignment.create({ data: { userId: input.userId, depotId, startDate: start } });
    return open;
  });
  await audit(actor, meta, {
    entity: "DepotAssignment",
    entityId: depotId,
    action: "depot.assign",
    before: closed ? { depotId: closed.depotId } : undefined,
    after: { userId: input.userId, depotId, startDate: input.startDate },
  });
  return getDepot(actor, depotId);
}

/** Ends an assignment today (or keeps a future one from starting). */
export async function endDepotAssignment(
  actor: SessionUser,
  assignmentId: string,
  meta: RequestMeta,
): Promise<void> {
  const row = await db.depotAssignment.findFirst({
    where: { id: assignmentId, endDate: null },
    select: { id: true, userId: true, depotId: true, startDate: true },
  });
  if (!row) throw new AppError("NOT_FOUND", "Assignment not found");
  await getDepot(actor, row.depotId);
  const today = todayDate();
  // A future assignment ends on its start day (empty range) rather than before it.
  const end = row.startDate > today ? row.startDate : today;
  await db.depotAssignment.update({ where: { id: row.id }, data: { endDate: end } });
  await audit(actor, meta, {
    entity: "DepotAssignment",
    entityId: row.id,
    action: "depot.unassign",
    before: { userId: row.userId, depotId: row.depotId },
    after: { endDate: dateToDay(end) },
  });
}

/** People who can be assigned to a depot, and org units a depot can cover. */
export async function getDepotOptions(): Promise<DepotOptions> {
  const [users, nodes] = await Promise.all([
    db.user.findMany({
      where: { deletedAt: null, status: "ACTIVE" },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    db.orgNode.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        depotCoverages: { select: { depotId: true } },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
      take: 5000,
    }),
  ]);
  return {
    users,
    nodes: nodes.map(({ depotCoverages, ...n }) => ({
      ...n,
      depotId: depotCoverages[0]?.depotId ?? null,
    })),
  };
}

/**
 * Sets which org units a depot serves (orders route to the nearest covering depot up the tree).
 * A unit belongs to one depot at a time: taking one another depot covers is refused.
 */
export async function setCoverage(
  actor: SessionUser,
  depotId: string,
  data: z.output<typeof coverageInputSchema>,
  meta: RequestMeta,
): Promise<DepotDto> {
  const before = await getDepot(actor, depotId);
  const nodeIds = [...new Set(data.nodeIds)];
  const nodes = await db.orgNode.count({ where: { id: { in: nodeIds }, deletedAt: null } });
  if (nodes !== nodeIds.length) {
    throw new AppError("VALIDATION", "Unknown org unit", { field: "nodeIds" });
  }
  const taken = await db.depotCoverage.findFirst({
    where: { nodeId: { in: nodeIds }, depotId: { not: depotId } },
    select: { node: { select: { name: true } }, depot: { select: { name: true } } },
  });
  if (taken) {
    throw new AppError("CONFLICT", "An org unit is already covered by another depot", {
      reason: "node_taken",
      node: taken.node.name,
      depot: taken.depot.name,
    });
  }
  try {
    await db.$transaction(async (tx) => {
      await tx.depotCoverage.deleteMany({ where: { depotId, nodeId: { notIn: nodeIds } } });
      await tx.depotCoverage.createMany({
        data: nodeIds.map((nodeId) => ({ depotId, nodeId })),
        skipDuplicates: true,
      });
    });
  } catch (err) {
    // Another depot took one of the units between the check and the insert.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "An org unit is already covered by another depot", {
        reason: "node_taken",
      });
    }
    throw err;
  }
  const after = await getDepot(actor, depotId);
  await audit(actor, meta, {
    entity: "Depot",
    entityId: depotId,
    action: "depot.coverage",
    before: { nodeIds: before.coverage.map((c) => c.id) },
    after: { nodeIds: after.coverage.map((c) => c.id) },
  });
  return after;
}
