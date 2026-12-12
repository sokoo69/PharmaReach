/**
 * What a support session may do. Pure and edge-safe (also runs in src/proxy.ts).
 */
import { PERMISSIONS, PERMS, type Permission } from "@/lib/permissions";

/** On the JWT and session while a platform super admin looks at a company. */
export type Impersonation = {
  /** ImpersonationSession id. */
  id: string;
  tenantId: string;
  tenantName: string;
  /** ms timestamp. */
  expiresAt: number;
};

export const IMPERSONATION_MINUTES = 30;

/**
 * Every "read" permission, for all territories. Not notifications: those are personal. Writing is
 * refused on top of this for every request that is not a read (requirePermission).
 */
export const READ_ONLY_PERMISSIONS: readonly Permission[] = [
  ...PERMISSIONS.filter((p) => p.endsWith(":read") && p !== PERMS.notification.read),
  PERMS.org.national,
];

export const isReadRequest = (method: string): boolean => method === "GET" || method === "HEAD";

type Claims = {
  tenantId: string | null;
  roleIds: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  loadedAt: number;
  impersonation?: Impersonation | null;
};

/** The company view laid over a super admin's own claims. */
export const impersonate = <T extends Claims>(token: T, impersonation: Impersonation): T => ({
  ...token,
  tenantId: impersonation.tenantId,
  roleIds: [],
  permissions: [...READ_ONLY_PERMISSIONS],
  // Off while looking at a company: the platform panel and its API stay closed.
  isSuperAdmin: false,
  impersonation,
});

/**
 * Past its time the view ends by itself. Only a super admin can have had one, so their own claims
 * are put back without a lookup; loadedAt 0 makes the next server request check them in the DB.
 */
export function endIfExpired<T extends Claims>(token: T, now: number): T {
  if (!token.impersonation || now < token.impersonation.expiresAt) return token;
  return {
    ...token,
    tenantId: null,
    roleIds: [],
    permissions: [],
    isSuperAdmin: true,
    loadedAt: 0,
    impersonation: null,
  };
}
