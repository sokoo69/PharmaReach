import { cache } from "react";
import NextAuth, { CredentialsSignin } from "next-auth";
import type { JWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import {
  AuthUnavailable,
  InvalidCredentials,
  RateLimited,
  TwoFactorRequired,
} from "@/modules/auth/errors";
import { deviceIdFromCookie, deviceKeyOf, deviceStatus } from "@/modules/devices/login";
import { isDeviceBound } from "@/modules/devices/rules";
import { loginSchema, otpLoginSchema, twoFactorLoginSchema } from "@/modules/auth/schema";
import { loadUserAccess } from "@/modules/auth/service/access";
import {
  beginLogin,
  completeTwoFactorLogin,
  deviceError,
  type AuthorizedUser,
  type LoginMethod,
} from "@/modules/auth/service/login";
import { verifyLoginOtp } from "@/modules/auth/service/otp";
import { permissionsInPlan } from "@/modules/billing/access";
import { endIfExpired, impersonate } from "@/modules/impersonation/claims";
import { activeImpersonation } from "@/modules/impersonation/service";
import { audit } from "./audit";
import { authConfig } from "./auth.config";
// Auth runs before a tenant is known, so it reads users with the unscoped client.
import { unscopedDb } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { consume, reset } from "./rate-limit";
import { getRequestMeta } from "./request-meta";

const WINDOW_SEC = 15 * 60;
/** Roles/permissions in the JWT are reloaded from the DB at most this often. */
const CLAIMS_TTL_MS = 5 * 60 * 1000;

export const isGoogleEnabled = () =>
  Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

let dummyHash: Promise<string> | undefined;
/** Verify against a dummy hash for unknown emails so response time does not reveal them. */
const getDummyHash = () => (dummyHash ??= hashPassword("not-a-real-password"));

/** Fails closed: if Redis is unreachable, logins are refused rather than left unlimited. */
async function enforceLimits(limits: [key: string, max: number][]): Promise<void> {
  let allowed: boolean;
  try {
    const results = await Promise.all(limits.map(([key, max]) => consume(key, max, WINDOW_SEC)));
    allowed = results.every((r) => r.allowed);
  } catch (err) {
    console.error("[auth] rate limiter unavailable", err);
    throw new AuthUnavailable();
  }
  if (!allowed) throw new RateLimited();
}

const DEVICE_STATUS = {
  device_pending: "pending",
  device_locked: "locked",
  device_missing: "missing",
} as const;

/** A field user's session is valid only while its device is the active one. */
async function deviceStillActive(claims: {
  userId: string;
  permissions: string[];
  isSuperAdmin: boolean;
  deviceKey?: string | null;
}): Promise<boolean> {
  if (!isDeviceBound(claims)) return true;
  return (await deviceStatus(claims.userId, claims.deviceKey)) === "ACTIVE";
}

/**
 * The user's claims from the DB, or null to sign them out. With a support session id, a platform
 * super admin gets the read-only view of that company instead, as long as it is still open.
 */
async function freshClaims(token: JWT, impersonationId: string | null): Promise<JWT | null> {
  const access = await loadUserAccess(token.userId);
  if (!access || !(await deviceStillActive({ ...access.claims, deviceKey: token.deviceKey })))
    return null;
  const own: JWT = { ...token, ...access.claims, loadedAt: Date.now(), impersonation: null };
  if (!impersonationId || !access.claims.isSuperAdmin) return own;
  const view = await activeImpersonation(impersonationId, token.userId);
  return view ? impersonate(own, view) : own;
}

/** Turns a first-factor success into an Auth.js user, or the 2FA / denied errors. */
async function finishFirstFactor(userId: string, method: LoginMethod): Promise<AuthorizedUser> {
  const result = await beginLogin(userId, method);
  if (result.status === "denied") throw new InvalidCredentials();
  if (result.status === "two_factor") throw new TwoFactorRequired();
  if (result.status !== "ok") throw deviceError(DEVICE_STATUS[result.status]);
  return result.user;
}

/** Redis/DB failures inside authorize() surface as "unavailable", not a generic 500. */
async function guarded(fn: () => Promise<AuthorizedUser>): Promise<AuthorizedUser> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CredentialsSignin) throw err;
    console.error("[auth] authorize failed", err);
    throw new AuthUnavailable();
  }
}

async function findGoogleUser(googleId: string, email: string) {
  const byGoogleId = await unscopedDb.user.findUnique({
    where: { googleId },
    select: { id: true },
  });
  if (byGoogleId) return byGoogleId;
  const byEmail = await unscopedDb.user.findUnique({
    where: { email },
    select: { id: true, googleId: true },
  });
  // An email already linked to a different Google account is not re-linked.
  if (!byEmail || byEmail.googleId) return null;
  const linked = await unscopedDb.user.update({
    where: { id: byEmail.id },
    data: { googleId },
    select: { id: true, tenantId: true },
  });
  await audit(linked, await getRequestMeta(), {
    entity: "User",
    entityId: linked.id,
    action: "user.google.link",
    after: { email },
  });
  return { id: linked.id };
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      id: "credentials",
      credentials: { email: {}, password: {} },
      authorize: (raw) =>
        guarded(async () => {
          const parsed = loginSchema.safeParse(raw);
          if (!parsed.success) throw new InvalidCredentials();
          const { email, password } = parsed.data;
          const { ip } = await getRequestMeta();
          await enforceLimits([
            [`login:email:${email}`, 5],
            [`login:ip:${ip}`, 30],
          ]);

          const user = await unscopedDb.user.findUnique({
            where: { email },
            select: { id: true, passwordHash: true },
          });
          const valid = await verifyPassword(
            password,
            user?.passwordHash ?? (await getDummyHash()),
          );
          if (!user?.passwordHash || !valid) throw new InvalidCredentials();

          await reset(`login:email:${email}`).catch(() => undefined);
          return finishFirstFactor(user.id, "password");
        }),
    }),
    Credentials({
      id: "otp",
      credentials: { phone: {}, code: {} },
      authorize: (raw) =>
        guarded(async () => {
          const parsed = otpLoginSchema.safeParse(raw);
          if (!parsed.success) throw new InvalidCredentials();
          const { phone, code } = parsed.data;
          const { ip } = await getRequestMeta();
          await enforceLimits([[`otp:verify:ip:${ip}`, 30]]);

          const result = await verifyLoginOtp(phone, code);
          if (result === "locked") throw new RateLimited();
          if (result !== "ok") throw new InvalidCredentials();

          const user = await unscopedDb.user.findUnique({ where: { phone }, select: { id: true } });
          if (!user) throw new InvalidCredentials();
          return finishFirstFactor(user.id, "otp");
        }),
    }),
    Credentials({
      id: "two-factor",
      credentials: { code: {} },
      authorize: (raw) =>
        guarded(async () => {
          const parsed = twoFactorLoginSchema.safeParse(raw);
          if (!parsed.success) throw new InvalidCredentials();
          return completeTwoFactorLogin(parsed.data.code);
        }),
    }),
    ...(isGoogleEnabled() ? [Google] : []),
  ],
  callbacks: {
    ...authConfig.callbacks,
    /** Google: only existing, active users with a verified email. Credentials pass through. */
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      const email = typeof profile?.email === "string" ? profile.email.toLowerCase() : null;
      if (!email || profile?.email_verified !== true) return false;

      const user = await findGoogleUser(account.providerAccountId, email);
      if (!user) return false;
      const result = await beginLogin(user.id, "google");
      if (result.status === "denied") return false;
      if (result.status === "two_factor") return "/login/2fa";
      if (result.status !== "ok") return `/login?code=${result.status}`;
      return true;
    },
    async jwt({ token: current, user, account, trigger, session }) {
      const token = endIfExpired(current, Date.now());
      if (account?.provider === "google") {
        const linked = await unscopedDb.user.findUnique({
          where: { googleId: account.providerAccountId },
          select: { id: true },
        });
        const access = linked && (await loadUserAccess(linked.id));
        if (!access) return null;
        // signIn() above already registered and approved this device.
        const deviceKey = isDeviceBound(access.claims)
          ? deviceKeyOf(await deviceIdFromCookie())
          : null;
        return {
          ...token,
          ...access.claims,
          name: access.profile.name,
          loadedAt: Date.now(),
          deviceKey,
        };
      }
      if (user?.id) {
        return {
          ...token,
          userId: user.id,
          tenantId: user.tenantId ?? null,
          roleIds: user.roleIds ?? [],
          permissions: user.permissions ?? [],
          isSuperAdmin: user.isSuperAdmin ?? false,
          loadedAt: user.loadedAt ?? Date.now(),
          deviceKey: user.deviceKey ?? null,
        };
      }
      // The browser can trigger an update too, so only our own field is read, and freshClaims
      // checks it against the stored, audited support session.
      if (trigger === "update") {
        const id = (session as { impersonationId?: unknown } | undefined)?.impersonationId;
        if (id !== null && typeof id !== "string") return token;
        return freshClaims(token, id);
      }
      if (Date.now() - token.loadedAt < CLAIMS_TTL_MS) return token;

      // Pick up role changes; sign out users who were disabled, deleted or lost their tenant.
      // Also signs out field users whose device was locked or replaced.
      return freshClaims(token, token.impersonation?.id ?? null);
    },
  },
});

/** One plan lookup per request, shared by the layout and the page. */
const visiblePermissions = cache((tenantId: string, held: string) =>
  permissionsInPlan(tenantId, held.split(",")),
);

/**
 * Session for pages and server actions that require a signed-in user. `permissions` leaves out
 * what the company's plan does not include (so menus and pages hide it); `heldPermissions` are all
 * the user's roles give, for deciding which roles they may hand out. API routes check both
 * themselves (requirePermission).
 */
export async function requireSession() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("UNAUTHENTICATED");
  const { user } = session;
  const held = user.permissions;
  const permissions =
    user.tenantId && held.length ? await visiblePermissions(user.tenantId, held.join(",")) : held;
  return { ...session, user: { ...user, permissions, heldPermissions: held } };
}

/** For changes to the user's own account: not while looking at a company. */
export async function requireOwnSession() {
  const session = await requireSession();
  if (session.user.impersonation) throw new Error("READ_ONLY");
  return session;
}
