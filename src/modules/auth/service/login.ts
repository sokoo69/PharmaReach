import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { recordAudit } from "@/lib/audit";
import { hmac } from "@/lib/crypto";
import { unscopedDb } from "@/lib/db";
import { getRedis } from "@/lib/redis";
import { getRequestMeta } from "@/lib/request-meta";
import { PENDING_2FA_COOKIE } from "../constants";
import { InvalidCredentials, RateLimited, TwoFactorExpired } from "../errors";
import { loadUserAccess, type UserAccess } from "./access";
import { verifySecondFactor } from "./two-factor";

export type LoginMethod = "password" | "otp" | "google";

/** Shape returned from authorize(); copied into the JWT by the jwt callback. */
export type AuthorizedUser = UserAccess["claims"] & {
  id: string;
  name: string;
  email: string | null;
  loadedAt: number;
};

export type BeginLoginResult =
  { status: "denied" } | { status: "two_factor" } | { status: "ok"; user: AuthorizedUser };

const PENDING_TTL_SEC = 5 * 60;
const MAX_2FA_ATTEMPTS = 5;

const pendingKey = (token: string) => `2fa:pending:${hmac(token)}`;

function toAuthorizedUser(access: UserAccess): AuthorizedUser {
  return {
    ...access.claims,
    id: access.claims.userId,
    name: access.profile.name,
    email: access.profile.email,
    loadedAt: Date.now(),
  };
}

async function onLoginSuccess(access: UserAccess, method: string): Promise<void> {
  const { ip, userAgent } = await getRequestMeta();
  const { userId, tenantId } = access.claims;
  await unscopedDb.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  await recordAudit({
    tenantId,
    actorId: userId,
    entity: "User",
    entityId: userId,
    action: "auth.login",
    after: { method },
    ip,
    userAgent,
  });
}

/** Store a pending second-factor login in Redis and hand the browser an httpOnly token cookie. */
async function startPendingTwoFactor(userId: string, method: LoginMethod): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  await getRedis().set(
    pendingKey(token),
    JSON.stringify({ userId, method }),
    "EX",
    PENDING_TTL_SEC,
  );
  (await cookies()).set(PENDING_2FA_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PENDING_TTL_SEC,
  });
}

/** Called after a first factor (password, OTP, Google) succeeds. */
export async function beginLogin(userId: string, method: LoginMethod): Promise<BeginLoginResult> {
  const access = await loadUserAccess(userId);
  if (!access) return { status: "denied" };
  if (access.twoFactorEnabled) {
    await startPendingTwoFactor(userId, method);
    return { status: "two_factor" };
  }
  await onLoginSuccess(access, method);
  return { status: "ok", user: toAuthorizedUser(access) };
}

/** Second step: verify a TOTP or backup code against the pending login in the cookie. */
export async function completeTwoFactorLogin(code: string): Promise<AuthorizedUser> {
  const jar = await cookies();
  const token = jar.get(PENDING_2FA_COOKIE)?.value;
  if (!token) throw new TwoFactorExpired();

  const redis = getRedis();
  const key = pendingKey(token);
  const raw = await redis.get(key);
  if (!raw) throw new TwoFactorExpired();
  const pending = JSON.parse(raw) as { userId: string; method: LoginMethod };

  const attempts = await redis.incr(`${key}:attempts`);
  if (attempts === 1) await redis.expire(`${key}:attempts`, PENDING_TTL_SEC);
  if (attempts > MAX_2FA_ATTEMPTS) {
    await redis.del(key, `${key}:attempts`);
    jar.delete(PENDING_2FA_COOKIE);
    throw new RateLimited();
  }

  const factor = await verifySecondFactor(pending.userId, code);
  if (!factor) throw new InvalidCredentials();

  await redis.del(key, `${key}:attempts`);
  jar.delete(PENDING_2FA_COOKIE);

  const access = await loadUserAccess(pending.userId);
  if (!access) throw new InvalidCredentials();
  await onLoginSuccess(access, `${pending.method}+${factor}`);
  return toAuthorizedUser(access);
}
