import { PERMS, type Permission } from "./permissions";

/** Anything carrying the session's permission list (session.user, a JWT, a test fixture). */
export type PermissionHolder = { permissions: readonly string[] };

/**
 * Tenant permission check. Platform super admins (User.isSuperAdmin) get no implicit grant here:
 * they work through the separate (super) routes and unscoped helper.
 */
export function can(user: PermissionHolder | null | undefined, permission: Permission): boolean {
  return Boolean(user?.permissions.includes(permission));
}

export function canAll(
  user: PermissionHolder | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.every((p) => can(user, p));
}

export function canAny(
  user: PermissionHolder | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((p) => can(user, p));
}

/** Permissions in `requested` that the user does not hold. Used to block privilege escalation. */
export function missingPermissions(user: PermissionHolder, requested: readonly string[]): string[] {
  const held = new Set(user.permissions);
  return requested.filter((p) => !held.has(p));
}

/** An external distributor account: nothing but the portal (and its notifications). */
export const isPortalOnly = (user: PermissionHolder): boolean =>
  can(user, PERMS.distributor.portal) &&
  user.permissions.every((p) => p === PERMS.distributor.portal || p === PERMS.notification.read);
