import type { DefaultSession } from "next-auth";
import type { Impersonation } from "@/modules/impersonation/claims";

/** Claims stored in the JWT and exposed on the session. */
type AuthClaims = {
  userId: string;
  /** null only for platform super admins. */
  tenantId: string | null;
  roleIds: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  /** Field users: HMAC of the approved device's id (src/modules/devices). */
  deviceKey?: string | null;
  /** Set while a platform super admin looks at a company, read-only (src/modules/impersonation). */
  impersonation?: Impersonation | null;
};

declare module "next-auth" {
  interface Session {
    /** Only sent to unstable_update: start (id) or end (null) looking at a company. */
    impersonationId?: string | null;
    user: Omit<AuthClaims, "userId"> & { id: string } & DefaultSession["user"];
  }
  interface User extends Partial<AuthClaims> {
    loadedAt?: number;
  }
}

declare module "@auth/core/jwt" {
  interface JWT extends AuthClaims {
    /** ms timestamp of the last claims reload from the DB. */
    loadedAt: number;
  }
}
