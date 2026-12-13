import type { NextRequest } from "next/server";
import { AppError } from "./errors";
import { consume, type RateLimitResult } from "./rate-limit";

/** Checks every API request passes before its handler runs (src/lib/api.ts). */

export type RateClass = "heavy" | "write" | "read";

/** Requests per user. Generous for people and for a phone sending a day of offline work. */
export const API_LIMITS: Record<RateClass, { limit: number; windowSec: number }> = {
  /** Files in or out and whole-company recalculations. */
  heavy: { limit: 30, windowSec: 10 * 60 },
  write: { limit: 120, windowSec: 60 },
  read: { limit: 600, windowSec: 60 },
};

const HEAVY: readonly { method: string; path: RegExp }[] = [
  { method: "GET", path: /^\/api\/v1\/exports\/(?!jobs(?:\/|$))[^/]+$/ },
  { method: "POST", path: /^\/api\/v1\/imports$/ },
  { method: "POST", path: /^\/api\/v1\/incentives\/calculate$/ },
  { method: "POST", path: /^\/api\/v1\/stock-alerts\/run$/ },
  { method: "POST", path: /^\/api\/v1\/billing\/checkout$/ },
];

const isRead = (method: string) => method === "GET" || method === "HEAD";

export function rateClassOf(method: string, pathname: string): RateClass {
  if (HEAVY.some((h) => h.method === method && h.path.test(pathname))) return "heavy";
  return isRead(method) ? "read" : "write";
}

const LIMITER_TIMEOUT_MS = 300;
const LIMITER_PAUSE_MS = 30_000;
let pausedUntil = 0;

/**
 * Per-user limit. Unlike sign-in (src/lib/auth.ts), this lets requests through when Redis is
 * down: these users are already signed in, and field work must not stop because of the counter.
 */
export async function enforceApiLimit(
  userId: string,
  method: string,
  pathname: string,
): Promise<void> {
  if (Date.now() < pausedUntil) return;
  const kind = rateClassOf(method, pathname);
  const { limit, windowSec } = API_LIMITS[kind];
  let result: RateLimitResult;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    result = await Promise.race([
      consume(`api:${kind}:${userId}`, limit, windowSec),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), LIMITER_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    pausedUntil = Date.now() + LIMITER_PAUSE_MS;
    console.error("[api] rate limiter unavailable, requests are not limited", err);
    return;
  } finally {
    clearTimeout(timer);
  }
  if (!result.allowed) {
    throw new AppError("RATE_LIMITED", "Too many requests, try again shortly", {
      retryAfterSec: result.retryAfterSec,
    });
  }
}

/**
 * The session cookie is SameSite=Lax, which already keeps it out of other sites' writes. Browsers
 * also say where a request comes from; refuse writes that another site started.
 */
export function assertSameSite(req: Pick<NextRequest, "method" | "headers">): void {
  if (!isRead(req.method) && req.headers.get("sec-fetch-site") === "cross-site") {
    throw new AppError("FORBIDDEN", "Cross-site request refused");
  }
}

const NUL = String.fromCharCode(0);

/** PostgreSQL text cannot hold a NUL character: such an id or filter is bad input, not a 500. */
export function assertCleanUrl(params: unknown, search: URLSearchParams): void {
  const values = [...Object.values((params ?? {}) as Record<string, unknown>), ...search.values()];
  if (values.some((v) => typeof v === "string" && v.includes(NUL))) {
    throw new AppError("VALIDATION", "Invalid characters");
  }
}

/** JSON.parse that leaves NUL characters out of strings (see assertCleanUrl). */
export function parseJsonText(text: string): unknown {
  if (!text.includes("\\u0000")) return JSON.parse(text);
  return JSON.parse(text, (_key, value: unknown) =>
    typeof value === "string" ? value.replaceAll(NUL, "") : value,
  );
}

/** Largest JSON body. Files go as multipart and have their own limits. */
export const MAX_JSON_BYTES = 1024 * 1024;

export async function readJsonBody(req: Request, maxBytes = MAX_JSON_BYTES): Promise<unknown> {
  const tooLarge = () =>
    new AppError("VALIDATION", "Body is too large", { reason: "body_too_large" });
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw tooLarge();
  const bytes = await req.arrayBuffer().catch(() => {
    throw new AppError("VALIDATION", "Body must be valid JSON");
  });
  // content-length may be missing or wrong.
  if (bytes.byteLength > maxBytes) throw tooLarge();
  try {
    return parseJsonText(new TextDecoder().decode(bytes));
  } catch {
    throw new AppError("VALIDATION", "Body must be valid JSON");
  }
}
