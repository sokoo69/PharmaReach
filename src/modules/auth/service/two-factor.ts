import { randomInt } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import { decrypt, encrypt, hmac, safeEqual } from "@/lib/crypto";
// Users' own security settings; super admins have no tenant, so this uses the unscoped client by id.
import { unscopedDb } from "@/lib/db";
import { consume } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";

const ISSUER = "PharmaReach";
const PERIOD_SEC = 30;
const BACKUP_CODE_COUNT = 10;
const BACKUP_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz"; // no 0/o, 1/l/i

export type SecondFactor = "totp" | "backup";
export type ManageError = "invalid_code" | "rate_limited" | "invalid_state";
export type ManageResult<T> = { ok: true; value: T } | { ok: false; error: ManageError };

function totp(secretBase32: string, label = "user"): TOTP {
  return new TOTP({
    issuer: ISSUER,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: PERIOD_SEC,
    secret: Secret.fromBase32(secretBase32),
  });
}

const normalizeBackup = (code: string) => code.toLowerCase().replace(/-/g, "");

function generateBackupCodes(): { plain: string[]; hashes: string[] } {
  const plain = Array.from({ length: BACKUP_CODE_COUNT }, () => {
    const chars = Array.from(
      { length: 8 },
      () => BACKUP_ALPHABET[randomInt(BACKUP_ALPHABET.length)],
    );
    return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
  });
  return { plain, hashes: plain.map((c) => hmac(`backup:${normalizeBackup(c)}`)) };
}

/** ±1 step clock drift; each accepted time step is single-use per user (replay guard). */
async function verifyTotp(userId: string, secretBase32: string, token: string): Promise<boolean> {
  const delta = totp(secretBase32).validate({ token, window: 1 });
  if (delta === null) return false;
  const counter = Math.floor(Date.now() / 1000 / PERIOD_SEC) + delta;
  const fresh = await getRedis().set(
    `2fa:used:${userId}:${counter}`,
    "1",
    "EX",
    PERIOD_SEC * 4,
    "NX",
  );
  return fresh === "OK";
}

/** Verify a TOTP or a backup code for a user with 2FA enabled. A used backup code is removed. */
export async function verifySecondFactor(
  userId: string,
  code: string,
): Promise<SecondFactor | null> {
  const user = await unscopedDb.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true, twoFactorBackupCodes: true },
  });
  if (!user?.twoFactorEnabled || !user.twoFactorSecret) return null;

  if (/^\d{6}$/.test(code)) {
    return (await verifyTotp(userId, decrypt(user.twoFactorSecret), code)) ? "totp" : null;
  }

  const hash = hmac(`backup:${normalizeBackup(code)}`);
  const match = user.twoFactorBackupCodes.find((h) => safeEqual(h, hash));
  if (!match) return null;
  // Conditional update: two concurrent requests cannot both spend the same code.
  const { count } = await unscopedDb.user.updateMany({
    where: { id: userId, twoFactorBackupCodes: { has: match } },
    data: { twoFactorBackupCodes: user.twoFactorBackupCodes.filter((h) => h !== match) },
  });
  return count === 1 ? "backup" : null;
}

async function manageAllowed(userId: string): Promise<boolean> {
  return (await consume(`2fa:manage:${userId}`, 10, 15 * 60)).allowed;
}

/** Step 1: new secret, stored encrypted but not active until confirmed. */
export async function startSetup(
  userId: string,
): Promise<ManageResult<{ qrDataUrl: string; secret: string }>> {
  const user = await unscopedDb.user.findUnique({
    where: { id: userId },
    select: { email: true, phone: true, name: true, twoFactorEnabled: true },
  });
  if (!user || user.twoFactorEnabled) return { ok: false, error: "invalid_state" };

  const secret = new Secret({ size: 20 }).base32;
  const uri = totp(secret, user.email ?? user.phone ?? user.name).toString();
  await unscopedDb.user.update({
    where: { id: userId },
    data: { twoFactorSecret: encrypt(secret) },
  });
  const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 224 });
  return { ok: true, value: { qrDataUrl, secret } };
}

/** Step 2: confirm with a code from the app; enables 2FA and returns backup codes (shown once). */
export async function confirmSetup(userId: string, code: string): Promise<ManageResult<string[]>> {
  if (!(await manageAllowed(userId))) return { ok: false, error: "rate_limited" };
  const user = await unscopedDb.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true },
  });
  if (!user?.twoFactorSecret || user.twoFactorEnabled) return { ok: false, error: "invalid_state" };
  if (!(await verifyTotp(userId, decrypt(user.twoFactorSecret), code))) {
    return { ok: false, error: "invalid_code" };
  }
  const codes = generateBackupCodes();
  await unscopedDb.user.update({
    where: { id: userId },
    data: { twoFactorEnabled: true, twoFactorBackupCodes: codes.hashes },
  });
  return { ok: true, value: codes.plain };
}

export async function disable(userId: string, code: string): Promise<ManageResult<null>> {
  if (!(await manageAllowed(userId))) return { ok: false, error: "rate_limited" };
  if (!(await verifySecondFactor(userId, code))) return { ok: false, error: "invalid_code" };
  await unscopedDb.user.update({
    where: { id: userId },
    data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: [] },
  });
  return { ok: true, value: null };
}

/** Replaces all backup codes. Requires a TOTP code (not a backup code). */
export async function regenerateBackupCodes(
  userId: string,
  code: string,
): Promise<ManageResult<string[]>> {
  if (!(await manageAllowed(userId))) return { ok: false, error: "rate_limited" };
  const user = await unscopedDb.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true },
  });
  if (!user?.twoFactorEnabled || !user.twoFactorSecret)
    return { ok: false, error: "invalid_state" };
  if (!/^\d{6}$/.test(code) || !(await verifyTotp(userId, decrypt(user.twoFactorSecret), code))) {
    return { ok: false, error: "invalid_code" };
  }
  const codes = generateBackupCodes();
  await unscopedDb.user.update({
    where: { id: userId },
    data: { twoFactorBackupCodes: codes.hashes },
  });
  return { ok: true, value: codes.plain };
}
