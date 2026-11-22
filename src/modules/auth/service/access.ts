// Auth runs before a tenant is known, so it reads users with the unscoped client.
import { unscopedDb } from "@/lib/db";

export type AuthClaims = {
  userId: string;
  tenantId: string | null;
  roleIds: string[];
  permissions: string[];
  isSuperAdmin: boolean;
};

export type UserAccess = {
  claims: AuthClaims;
  profile: { name: string; email: string | null };
  twoFactorEnabled: boolean;
};

/** Current claims for a user, or null if the user or their tenant may not sign in. */
export async function loadUserAccess(userId: string): Promise<UserAccess | null> {
  const user = await unscopedDb.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      tenantId: true,
      status: true,
      deletedAt: true,
      isSuperAdmin: true,
      twoFactorEnabled: true,
      tenant: { select: { status: true, deletedAt: true } },
      userRoles: {
        where: { role: { deletedAt: null } },
        select: {
          roleId: true,
          role: { select: { permissions: { select: { permission: true } } } },
        },
      },
    },
  });
  if (!user || user.status !== "ACTIVE" || user.deletedAt) return null;
  if (!user.tenantId && !user.isSuperAdmin) return null;
  if (user.tenant && (user.tenant.status !== "ACTIVE" || user.tenant.deletedAt)) return null;

  const permissions = new Set(
    user.userRoles.flatMap((ur) => ur.role.permissions.map((p) => p.permission)),
  );
  return {
    claims: {
      userId,
      tenantId: user.tenantId,
      roleIds: user.userRoles.map((ur) => ur.roleId),
      permissions: [...permissions].sort(),
      isSuperAdmin: user.isSuperAdmin,
    },
    profile: { name: user.name, email: user.email },
    twoFactorEnabled: user.twoFactorEnabled,
  };
}
