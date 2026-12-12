import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { missingPermissions } from "@/lib/rbac";
import { withinPlan } from "@/modules/billing/access";
import type { UserListItem, UserListQuery } from "./schema";

type Meta = RequestMeta;

export const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  userRoles: { select: { role: { select: { id: true, key: true, name: true } } } },
} as const;

export type UserRow = Omit<UserListItem, "roles"> & {
  userRoles: { role: UserListItem["roles"][number] }[];
};

export const toItem = ({ userRoles, ...user }: UserRow): UserListItem => ({
  ...user,
  roles: userRoles.map((ur) => ur.role).sort((a, b) => a.name.localeCompare(b.name)),
});

export async function listUsers(
  query: UserListQuery,
): Promise<{ items: UserListItem[]; total: number }> {
  const where = {
    deletedAt: null,
    ...(query.status && { status: query.status }),
    ...(query.q && {
      OR: [
        { name: { contains: query.q, mode: "insensitive" as const } },
        { email: { contains: query.q, mode: "insensitive" as const } },
        { phone: { contains: query.q } },
      ],
    }),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({ where, select: userSelect, orderBy: { name: "asc" }, ...skipTake(query) }),
    db.user.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

/** Actors may only add or remove roles whose permissions they hold themselves. */
export async function assertRolesGrantable(actor: SessionUser, roleIds: string[]): Promise<void> {
  if (!roleIds.length) return;
  const touched = await db.role.findMany({
    where: { id: { in: roleIds } },
    select: { permissions: { select: { permission: true } } },
  });
  const missing = missingPermissions(
    actor,
    touched.flatMap((r) => r.permissions.map((p) => p.permission)),
  );
  if (missing.length) {
    throw new AppError("FORBIDDEN", "You can only assign roles whose permissions you have", {
      missing: [...new Set(missing)],
    });
  }
}

/**
 * Replace a user's roles. Actors cannot change their own roles, and may only add or remove roles
 * whose permissions they hold themselves.
 */
export async function setUserRoles(
  actor: SessionUser,
  userId: string,
  roleIds: string[],
  meta: Meta,
): Promise<UserListItem> {
  if (userId === actor.id) throw new AppError("FORBIDDEN", "You cannot change your own roles");

  const user = await db.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: userSelect,
  });
  if (!user) throw new AppError("NOT_FOUND", "User not found");

  const roles = await db.role.findMany({
    where: { id: { in: roleIds }, deletedAt: null },
    select: { id: true, permissions: { select: { permission: true } } },
  });
  if (roles.length !== roleIds.length)
    throw new AppError("VALIDATION", "Unknown role", { field: "roleIds" });

  const currentIds = user.userRoles.map((ur) => ur.role.id);
  const added = roleIds.filter((id) => !currentIds.includes(id));
  const removed = currentIds.filter((id) => !roleIds.includes(id));
  if (!added.length && !removed.length) return toItem(user);

  await assertRolesGrantable(actor, [...added, ...removed]);

  await db.$transaction((tx) =>
    withinPlan(tx, async () => {
      if (removed.length)
        await tx.userRole.deleteMany({ where: { userId, roleId: { in: removed } } });
      if (added.length) {
        await tx.userRole.createMany({
          data: added.map((roleId) => ({ userId, roleId })),
          skipDuplicates: true,
        });
      }
    }),
  );

  const updated = await db.user.findFirstOrThrow({ where: { id: userId }, select: userSelect });
  const roleNames = (u: UserRow) => u.userRoles.map((ur) => ur.role.name).sort();
  await audit(actor, meta, {
    entity: "User",
    entityId: userId,
    action: "user.roles.update",
    before: { roles: roleNames(user) },
    after: { roles: roleNames(updated) },
  });
  return toItem(updated);
}
