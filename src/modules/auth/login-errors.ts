import { AuthError, CredentialsSignin } from "next-auth";
import { DEVICE_CODES } from "@/modules/devices/rules";

export { DEVICE_CODES };

export type LoginError =
  | "invalid"
  | "invalidPhone"
  | "rateLimited"
  | "unavailable"
  | "twoFactorRequired"
  | "twoFactorExpired"
  | "googleDenied"
  | "devicePending"
  | "deviceLocked"
  | "deviceMissing";

const BY_CODE: Record<string, LoginError> = {
  invalid: "invalid",
  rate_limited: "rateLimited",
  unavailable: "unavailable",
  "2fa_required": "twoFactorRequired",
  "2fa_expired": "twoFactorExpired",
  device_pending: "devicePending",
  device_locked: "deviceLocked",
  device_missing: "deviceMissing",
};

export function loginErrorForCode(code: unknown): LoginError | null {
  return typeof code === "string" && (DEVICE_CODES as readonly string[]).includes(code)
    ? BY_CODE[code]
    : null;
}

/** Maps an Auth.js error to a UI error key; returns null for non-auth errors (rethrow those). */
export function toLoginError(err: unknown): LoginError | null {
  if (!(err instanceof AuthError)) return null;
  if (err instanceof CredentialsSignin) return BY_CODE[err.code] ?? "invalid";
  return "unavailable";
}

export const DEFAULT_REDIRECT = "/dashboard";

/** Only same-origin relative paths; prevents open redirects. */
export function safeRedirect(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return DEFAULT_REDIRECT;
  // Browsers drop tabs and newlines and read "\\" as "/", so "/<tab>/evil.com" leaves the site.
  if (/[\\\u0000-\u0020]/.test(value)) return DEFAULT_REDIRECT;
  if (value.startsWith("//") || value.startsWith("/login")) {
    return DEFAULT_REDIRECT;
  }
  return value;
}
