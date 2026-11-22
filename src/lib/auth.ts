import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { loginSchema } from "@/modules/auth/schema";
import { authConfig } from "./auth.config";
// Auth runs before a tenant is known, so it reads users with the unscoped client.
import { unscopedDb } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { consume, reset } from "./rate-limit";

class InvalidCredentials extends CredentialsSignin {
  code = "invalid";
}
class RateLimited extends CredentialsSignin {
  code = "rate_limited";
}
class AuthUnavailable extends CredentialsSignin {
  code = "unavailable";
}

const LOGIN_WINDOW_SEC = 15 * 60;
const MAX_ATTEMPTS_PER_EMAIL = 5;
const MAX_ATTEMPTS_PER_IP = 30;
/** Roles/permissions in the JWT are reloaded from the DB at most this often. */
const CLAIMS_TTL_MS = 5 * 60 * 1000;

let dummyHash: Promise<string> | undefined;
/** Verify against a dummy hash for unknown emails so response time does not reveal them. */
const getDummyHash = () => (dummyHash ??= hashPassword("not-a-real-password"));

/** X-Forwarded-For is only trustworthy behind a reverse proxy that sets it. */
function clientIp(request: Request | undefined): string {
  const forwarded = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request?.headers.get("x-real-ip") || "unknown";
}

/** Fails closed: if Redis is unreachable, logins are refused rather than left unlimited. */
async function enforceLoginRateLimit(email: string, ip: string): Promise<void> {
  let allowed: boolean;
  try {
    const [byEmail, byIp] = await Promise.all([
      consume(`login:email:${email}`, MAX_ATTEMPTS_PER_EMAIL, LOGIN_WINDOW_SEC),
      consume(`login:ip:${ip}`, MAX_ATTEMPTS_PER_IP, LOGIN_WINDOW_SEC),
    ]);
    allowed = byEmail.allowed && byIp.allowed;
  } catch (err) {
    console.error("[auth] rate limiter unavailable", err);
    throw new AuthUnavailable();
  }
  if (!allowed) throw new RateLimited();
}

/** Current claims for a user, or null if the user or their tenant may not sign in. */
async function loadClaims(userId: string) {
  const user = await unscopedDb.user.findUnique({
    where: { id: userId },
    select: {
      tenantId: true,
      status: true,
      deletedAt: true,
      isSuperAdmin: true,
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
    userId,
    tenantId: user.tenantId,
    roleIds: user.userRoles.map((ur) => ur.roleId),
    permissions: [...permissions].sort(),
    isSuperAdmin: user.isSuperAdmin,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) throw new InvalidCredentials();
        const { email, password } = parsed.data;

        await enforceLoginRateLimit(email, clientIp(request));

        const user = await unscopedDb.user.findUnique({
          where: { email },
          select: { id: true, name: true, email: true, passwordHash: true },
        });
        const valid = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
        if (!user?.passwordHash || !valid) throw new InvalidCredentials();

        const claims = await loadClaims(user.id);
        if (!claims) throw new InvalidCredentials();

        await Promise.all([
          reset(`login:email:${email}`).catch(() => undefined),
          unscopedDb.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
        ]);

        return { id: user.id, name: user.name, email: user.email, ...claims, loadedAt: Date.now() };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user?.id) {
        return {
          ...token,
          userId: user.id,
          tenantId: user.tenantId ?? null,
          roleIds: user.roleIds ?? [],
          permissions: user.permissions ?? [],
          isSuperAdmin: user.isSuperAdmin ?? false,
          loadedAt: user.loadedAt ?? Date.now(),
        };
      }
      if (Date.now() - token.loadedAt < CLAIMS_TTL_MS) return token;

      // Pick up role changes; sign out users who were disabled, deleted or lost their tenant.
      const claims = await loadClaims(token.userId);
      return claims ? { ...token, ...claims, loadedAt: Date.now() } : null;
    },
  },
});

/** Session for server code that requires a signed-in user. */
export async function requireSession() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("UNAUTHENTICATED");
  return session;
}
