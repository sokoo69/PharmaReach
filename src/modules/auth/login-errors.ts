import { AuthError, CredentialsSignin } from "next-auth";

export type LoginError =
  | "invalid"
  | "invalidPhone"
  | "rateLimited"
  | "unavailable"
  | "twoFactorRequired"
  | "twoFactorExpired"
  | "googleDenied";

const BY_CODE: Record<string, LoginError> = {
  invalid: "invalid",
  rate_limited: "rateLimited",
  unavailable: "unavailable",
  "2fa_required": "twoFactorRequired",
  "2fa_expired": "twoFactorExpired",
};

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
  if (value.startsWith("//") || value.startsWith("/\\") || value.startsWith("/login")) {
    return DEFAULT_REDIRECT;
  }
  return value;
}
