import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/generated/prisma/client";
import { countLiveAssignments } from "@/modules/assignments/service";
import { countDoctorsInTerritory } from "@/modules/doctors/service";
import { countPharmaciesInTerritory } from "@/modules/pharmacies/service";
import {
  PARENT_TYPE,
  type OrgNodeCreateData,
  type OrgNodeDto,
  type OrgNodeUpdateData,
} from "./schema";

const select = { id: true, type: true, parentId: true, code: true, name: true } as const;

const snapshot = (n: OrgNodeDto) => ({
  type: n.type,
  parentId: n.parentId,
  code: n.code,
  name: n.name,
});

const auditNode = (
  actor: SessionUser,
  meta: RequestMeta,
  action: string,
  id: string,
  before?: OrgNodeDto,
  after?: OrgNodeDto,
) =>
  audit(actor, meta, {
    entity: "OrgNode",
    entityId: id,
    action,
    before: before && snapshot(before),
    after: after && snapshot(after),
  });

async function findNode(id: string): Promise<OrgNodeDto> {
  const node = await db.orgNode.findFirst({ where: { id, deletedAt: null }, select });
  if (!node) throw new AppError("NOT_FOUND", "Org unit not found");
  return node;
}

/** Codes are unique per tenant, including soft-deleted units (they stay reserved). */
async function assertCodeFree(code: string, exceptId?: string): Promise<void> {
  const clash = await db.orgNode.findFirst({
    where: { code, NOT: { id: exceptId } },
    select: { id: true },
  });
  if (clash) throw codeTaken();
}

const codeTaken = () =>
  new AppError("CONFLICT", "This code is already used", { field: "code", reason: "code_taken" });

/** Two concurrent writes can pass assertCodeFree; the unique index is the final guard. */
async function guardUnique<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw codeTaken();
    }
    throw err;
  }
}

/** All active units of the tenant, flat. The client builds the tree. */
export async function listOrgNodes(): Promise<OrgNodeDto[]> {
  return db.orgNode.findMany({
    where: { deletedAt: null },
    select,
    orderBy: [{ code: "asc" }],
  });
}

export async function createOrgNode(
  actor: SessionUser,
  data: OrgNodeCreateData,
  meta: RequestMeta,
): Promise<OrgNodeDto> {
  const expectedParent = PARENT_TYPE[data.type];
  let parentId: string | null = null;
  if (expectedParent) {
    const parent = await db.orgNode.findFirst({
      where: { id: data.parentId ?? "", deletedAt: null },
      select: { id: true, type: true },
    });
    if (!parent) throw new AppError("NOT_FOUND", "Parent unit not found", { field: "parentId" });
    if (parent.type !== expectedParent) {
      throw new AppError("VALIDATION", `A ${data.type} must belong to a ${expectedParent}`, {
        field: "parentId",
        reason: "parent_rule",
      });
    }
    parentId = parent.id;
  }
  await assertCodeFree(data.code);

  const created = await guardUnique(() =>
    db.orgNode.create({
      data: { type: data.type, parentId, code: data.code, name: data.name },
      select,
    }),
  );
  await auditNode(actor, meta, "org_node.create", created.id, undefined, created);
  return created;
}

export async function updateOrgNode(
  actor: SessionUser,
  id: string,
  data: OrgNodeUpdateData,
  meta: RequestMeta,
): Promise<OrgNodeDto> {
  const before = await findNode(id);
  if (data.code !== before.code) await assertCodeFree(data.code, id);

  const after = await guardUnique(() =>
    db.orgNode.update({ where: { id }, data: { code: data.code, name: data.name }, select }),
  );
  await auditNode(actor, meta, "org_node.update", id, before, after);
  return after;
}

/** Soft delete. Blocked while the unit has active child units, current/future assignments, doctors or pharmacies. */
export async function deleteOrgNode(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const before = await findNode(id);
  const children = await db.orgNode.count({ where: { parentId: id, deletedAt: null } });
  if (children > 0) {
    throw new AppError("CONFLICT", "Delete or empty the child units first", {
      reason: "has_children",
      children,
    });
  }
  const assignments = await countLiveAssignments(id);
  if (assignments > 0) {
    throw new AppError("CONFLICT", "End or transfer the current assignments first", {
      reason: "has_assignments",
      assignments,
    });
  }
  const doctors = await countDoctorsInTerritory(id);
  if (doctors > 0) {
    throw new AppError("CONFLICT", "Move or delete the doctors in this unit first", {
      reason: "has_doctors",
      doctors,
    });
  }
  const pharmacies = await countPharmaciesInTerritory(id);
  if (pharmacies > 0) {
    throw new AppError("CONFLICT", "Move or delete the pharmacies in this unit first", {
      reason: "has_pharmacies",
      pharmacies,
    });
  }
  await db.orgNode.update({ where: { id }, data: { deletedAt: new Date() } });
  await auditNode(actor, meta, "org_node.delete", id, before);
}
