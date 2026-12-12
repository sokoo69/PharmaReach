import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { missingPermissions } from "@/lib/rbac";
import type { SessionUser } from "@/lib/api";
import { withinPlan } from "@/modules/billing/access";
import type { RoleDto } from "./schema";
import type { z } from "zod";
import type { roleInputSchema } from "./schema";

type RoleData = z.output<typeof roleInputSchema>;
type Meta = RequestMeta;

const roleSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  permissions: { select: { permission: true } },
  _count: { select: { userRoles: true } },
} as const;

type RoleRow = {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: { permission: string }[];
  _count: { userRoles: number };
};

function toDto(role: RoleRow): RoleDto {
  return {
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: role.permissions.map((p) => p.permission).sort(),
    userCount: role._count.userRoles,
  };
}

/** Users may only grant or revoke permissions they hold themselves (no privilege escalation). */
function assertCanChange(actor: SessionUser, changed: readonly string[]): void {
  const missing = missingPermissions(actor, changed);
  if (missing.length) {
    throw new AppError("FORBIDDEN", "You can only grant or revoke permissions you have", {
      missing,
    });
  }
}

async function assertNameFree(name: string, exceptId?: string): Promise<void> {
  const clash = await db.role.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, deletedAt: null, NOT: { id: exceptId } },
    select: { id: true },
  });
  if (clash)
    throw new AppError("CONFLICT", "A role with this name already exists", { field: "name" });
}

async function findRole(id: string): Promise<RoleRow> {
  const role = await db.role.findFirst({ where: { id, deletedAt: null }, select: roleSelect });
  if (!role) throw new AppError("NOT_FOUND", "Role not found");
  return role;
}

const snapshot = (role: RoleDto) => ({
  name: role.name,
  description: role.description,
  permissions: role.permissions,
});

const auditRole = (
  actor: SessionUser,
  meta: Meta,
  action: string,
  entityId: string,
  before?: RoleDto,
  after?: RoleDto,
) =>
  audit(actor, meta, {
    entity: "Role",
    entityId,
    action,
    before: before && snapshot(before),
    after: after && snapshot(after),
  });

export async function listRoles(): Promise<RoleDto[]> {
  const roles = await db.role.findMany({
    where: { deletedAt: null },
    select: roleSelect,
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });
  return roles.map(toDto);
}

export async function getRole(id: string): Promise<RoleDto> {
  return toDto(await findRole(id));
}

export async function createRole(actor: SessionUser, data: RoleData, meta: Meta): Promise<RoleDto> {
  assertCanChange(actor, data.permissions);
  await assertNameFree(data.name);

  const id = await db.$transaction(async (tx) => {
    const role = await tx.role.create({
      data: { name: data.name, description: data.description ?? null, isSystem: false },
      select: { id: true },
    });
    await tx.rolePermission.createMany({
      data: data.permissions.map((permission) => ({ roleId: role.id, permission })),
    });
    return role.id;
  });

  const created = await getRole(id);
  await auditRole(actor, meta, "role.create", id, undefined, created);
  return created;
}

export async function updateRole(
  actor: SessionUser,
  id: string,
  data: RoleData,
  meta: Meta,
): Promise<RoleDto> {
  const before = toDto(await findRole(id));
  if (before.isSystem)
    throw new AppError("FORBIDDEN", "System roles cannot be changed; duplicate it instead");

  const current = new Set(before.permissions);
  const next = new Set<string>(data.permissions);
  const added = data.permissions.filter((p) => !current.has(p));
  const removed = before.permissions.filter((p) => !next.has(p));
  assertCanChange(actor, [...added, ...removed]);
  await assertNameFree(data.name, id);

  await db.$transaction((tx) =>
    // Letting a role record visits turns everyone who holds it into an MPO.
    withinPlan(tx, async () => {
      await tx.role.update({
        where: { id },
        data: { name: data.name, description: data.description ?? null },
      });
      if (removed.length) {
        await tx.rolePermission.deleteMany({ where: { roleId: id, permission: { in: removed } } });
      }
      if (added.length) {
        await tx.rolePermission.createMany({
          data: added.map((permission) => ({ roleId: id, permission })),
        });
      }
    }),
  );

  const after = await getRole(id);
  await auditRole(actor, meta, "role.update", id, before, after);
  return after;
}

/** Custom roles only, and only when nobody holds them. Hard delete; the audit log keeps a snapshot. */
export async function deleteRole(actor: SessionUser, id: string, meta: Meta): Promise<void> {
  const before = toDto(await findRole(id));
  if (before.isSystem) throw new AppError("FORBIDDEN", "System roles cannot be deleted");
  if (before.userCount > 0) {
    throw new AppError("CONFLICT", "Remove this role from all users before deleting it", {
      userCount: before.userCount,
    });
  }
  assertCanChange(actor, before.permissions);
  await db.role.delete({ where: { id } });
  await auditRole(actor, meta, "role.delete", id, before);
}
