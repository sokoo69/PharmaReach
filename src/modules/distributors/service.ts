import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { Prisma } from "@/generated/prisma/client";
import { depotInScope, getDepotScope, type DepotScope } from "@/modules/depots/scope";
import type { DistributorData, DistributorDto, DistributorListQuery } from "./schema";

const select = {
  id: true,
  code: true,
  name: true,
  ownerName: true,
  phone: true,
  address: true,
  status: true,
  depot: { select: { id: true, code: true, name: true } },
} satisfies Prisma.DistributorSelect;

/** Distributors of depots in scope; a depot filter outside the scope matches nothing. */
function listWhere(scope: DepotScope, q: DistributorListQuery): Prisma.DistributorWhereInput {
  const depot = q.depotId
    ? { depotId: depotInScope(scope, q.depotId) ? q.depotId : "__none__" }
    : scope.all
      ? {}
      : { depotId: { in: scope.depotIds } };
  return {
    deletedAt: null,
    ...depot,
    ...(q.status && { status: q.status }),
    ...(q.q && {
      OR: [
        { name: { contains: q.q, mode: "insensitive" } },
        { code: { contains: q.q, mode: "insensitive" } },
        { ownerName: { contains: q.q, mode: "insensitive" } },
        { phone: { contains: q.q.replace(/^0/, "") } },
      ],
    }),
  };
}

export async function listDistributors(
  user: SessionUser,
  q: DistributorListQuery,
): Promise<{ items: DistributorDto[]; total: number }> {
  const where = listWhere(await getDepotScope(user), q);
  const [items, total] = await Promise.all([
    db.distributor.findMany({ where, select, orderBy: { name: "asc" }, ...skipTake(q) }),
    db.distributor.count({ where }),
  ]);
  return { items, total };
}

async function find(scope: DepotScope, id: string): Promise<DistributorDto> {
  const row = await db.distributor.findFirst({ where: { id, deletedAt: null }, select });
  if (!row || !depotInScope(scope, row.depot.id))
    throw new AppError("NOT_FOUND", "Distributor not found");
  return row;
}

export async function getDistributor(user: SessionUser, id: string): Promise<DistributorDto> {
  return find(await getDepotScope(user), id);
}

/** The depot must exist and be in the actor's scope (Depot Manager: own depot only). */
async function assertDepot(scope: DepotScope, depotId: string): Promise<void> {
  const depot = depotInScope(scope, depotId)
    ? await db.depot.findFirst({ where: { id: depotId, deletedAt: null }, select: { id: true } })
    : null;
  if (!depot) throw new AppError("VALIDATION", "Choose a depot", { field: "depotId" });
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

const snapshot = (d: DistributorDto) => ({ ...d, id: undefined, depot: d.depot.code });

export async function createDistributor(
  actor: SessionUser,
  data: DistributorData,
  meta: RequestMeta,
): Promise<DistributorDto> {
  await assertDepot(await getDepotScope(actor), data.depotId);
  const row = await db.distributor.create({ data, select }).catch(duplicate);
  await audit(actor, meta, {
    entity: "Distributor",
    entityId: row.id,
    action: "distributor.create",
    after: snapshot(row),
  });
  return row;
}

export async function updateDistributor(
  actor: SessionUser,
  id: string,
  data: DistributorData,
  meta: RequestMeta,
): Promise<DistributorDto> {
  const scope = await getDepotScope(actor);
  const before = await find(scope, id);
  await assertDepot(scope, data.depotId);
  const row = await db.distributor.update({ where: { id }, data, select }).catch(duplicate);
  await audit(actor, meta, {
    entity: "Distributor",
    entityId: id,
    action: "distributor.update",
    before: snapshot(before),
    after: snapshot(row),
  });
  return row;
}

export async function deleteDistributor(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const before = await find(await getDepotScope(actor), id);
  await db.distributor.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(actor, meta, {
    entity: "Distributor",
    entityId: id,
    action: "distributor.delete",
    before: snapshot(before),
  });
}
