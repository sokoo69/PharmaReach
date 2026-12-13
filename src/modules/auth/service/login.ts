import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { audit } from "@/lib/audit";
import { hmac } from "@/lib/crypto";
import { unscopedDb } from "@/lib/db";
import { consume, reset } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import { getRequestMeta } from "@/lib/request-meta";
import { deviceIdFromCookie, registerLoginDevice } from "@/modules/devices/login";
import { isDeviceBound } from "@/modules/devices/rules";
import { PENDING_2FA_COOKIE } from "../constants";
import {
  DeviceLocked,
  DeviceMissing,
  DevicePending,
  InvalidCredentials,
  RateLimited,
  TwoFactorExpired,
} from "../errors";
import { loadUserAccess, type UserAccess } from "./access";
import { verifySecondFactor } from "./two-factor";

export type LoginMethod = "password" | "otp" | "google";

/** Shape returned from authorize(); copied into the JWT by the jwt callback. */
export type AuthorizedUser = UserAccess["claims"] & {
  id: string;
  name: string;
  email: string | null;
  loadedAt: number;
  /** Field users: the approved device this session belongs to. */
  deviceKey: string | null;
};

export type BeginLoginResult =
  | { status: "denied" }
  | { status: "device_pending" | "device_locked" | "device_missing" }
  | { status: "two_factor" }
  | { status: "ok"; user: AuthorizedUser };

const PENDING_TTL_SEC = 5 * 60;
const MAX_2FA_ATTEMPTS = 5;
/** Across all of a user's pending logins, so signing in again does not buy more guesses. */
const USER_2FA_LIMIT = { attempts: 10, windowSec: 15 * 60 };

const pendingKey = (token: string) => `2fa:pending:${hmac(token)}`;

function toAuthorizedUser(access: UserAccess, deviceKey: string | null): AuthorizedUser {
  return {
    ...access.claims,
    id: access.claims.userId,
    name: access.profile.name,
    email: access.profile.email,
    loadedAt: Date.now(),
    deviceKey,
  };
}

type DeviceGate =
  { ok: true; deviceKey: string | null } | { ok: false; status: "pending" | "locked" | "missing" };

/** Field users may sign in only from their one approved device (src/modules/devices). */
async function checkDevice(access: UserAccess): Promise<DeviceGate> {
  if (!isDeviceBound(access.claims) || !access.claims.tenantId)
    return { ok: true, deviceKey: null };
  const meta = await getRequestMeta();
  const result = await registerLoginDevice({
    userId: access.claims.userId,
    tenantId: access.claims.tenantId,
    rawId: await deviceIdFromCookie(),
    userAgent: meta.userAgent,
    ip: meta.ip,
  });
  return result.status === "ok"
    ? { ok: true, deviceKey: result.deviceKey }
    : { ok: false, status: result.status };
}

async function onLoginSuccess(access: UserAccess, method: string): Promise<void> {
  const { userId, tenantId } = access.claims;
  await unscopedDb.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  await audit({ id: userId, tenantId }, await getRequestMeta(), {
    entity: "User",
    entityId: userId,
    action: "auth.login",
    after: { method },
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
  // Before the second factor, so a locked phone never gets as far as the code screen.
  const device = await checkDevice(access);
  if (!device.ok) return { status: `device_${device.status}` };
  if (access.twoFactorEnabled) {
    await startPendingTwoFactor(userId, method);
    return { status: "two_factor" };
  }
  await onLoginSuccess(access, method);
  return { status: "ok", user: toAuthorizedUser(access, device.deviceKey) };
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
  const userKey = `2fa:login:${pending.userId}`;
  const perUser = await consume(userKey, USER_2FA_LIMIT.attempts, USER_2FA_LIMIT.windowSec);
  if (attempts > MAX_2FA_ATTEMPTS || !perUser.allowed) {
    await redis.del(key, `${key}:attempts`);
    jar.delete(PENDING_2FA_COOKIE);
    throw new RateLimited();
  }

  const factor = await verifySecondFactor(pending.userId, code);
  if (!factor) throw new InvalidCredentials();

  await redis.del(key, `${key}:attempts`);
  await reset(userKey);
  jar.delete(PENDING_2FA_COOKIE);

  const access = await loadUserAccess(pending.userId);
  if (!access) throw new InvalidCredentials();
  const device = await checkDevice(access);
  if (!device.ok) throw deviceError(device.status);
  await onLoginSuccess(access, `${pending.method}+${factor}`);
  return toAuthorizedUser(access, device.deviceKey);
}

export function deviceError(status: "pending" | "locked" | "missing") {
  if (status === "locked") return new DeviceLocked();
  if (status === "missing") return new DeviceMissing();
  return new DevicePending();
}
