import type { Prisma } from "@/generated/prisma/client";
import { SYSTEM_ROLE_KEYS, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";

type Tx = Prisma.TransactionClient;

/**
 * Create or sync a tenant's system roles (names + permissions) inside a transaction.
 * Runs on the unscoped client, so tenantId is passed explicitly everywhere.
 * System roles no longer in SYSTEM_ROLES are deleted when unused, else kept as custom roles.
 */
export async function syncSystemRoles(
  tx: Tx,
  tenantId: string,
): Promise<Record<SystemRoleKey, string>> {
  const ids = {} as Record<SystemRoleKey, string>;
  for (const key of SYSTEM_ROLE_KEYS) {
    const def = SYSTEM_ROLES[key];
    const role = await tx.role.upsert({
      where: { tenantId_key: { tenantId, key } },
      update: { name: def.name, isSystem: true, deletedAt: null },
      create: { tenantId, key, name: def.name, isSystem: true },
      select: { id: true },
    });
    await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
    await tx.rolePermission.createMany({
      data: def.permissions.map((permission) => ({ tenantId, roleId: role.id, permission })),
    });
    ids[key] = role.id;
  }

  const obsolete = await tx.role.findMany({
    where: { tenantId, isSystem: true, key: { notIn: SYSTEM_ROLE_KEYS } },
    select: { id: true, _count: { select: { userRoles: true } } },
  });
  for (const role of obsolete) {
    if (role._count.userRoles === 0) await tx.role.delete({ where: { id: role.id } });
    else await tx.role.update({ where: { id: role.id }, data: { isSystem: false, key: null } });
  }
  return ids;
}
