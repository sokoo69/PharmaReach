/**
 * Unexpected errors for the platform health page: hourly counts and the latest few, in Redis for a
 * week. Never throws and never waits: reporting a failure must not cause one.
 */
import { getRedis } from "./redis";

export const ERROR_SOURCES = ["api", "page", "worker"] as const;
export type ErrorSource = (typeof ERROR_SOURCES)[number];
export type RecentError = { at: string; source: ErrorSource; where: string; message: string };

const HOUR_MS = 3_600_000;
const KEEP_SEC = 8 * 24 * 3600;
const RECENT_KEY = "errors:recent";
const RECENT_MAX = 50;

/** "2026121206": UTC hour. */
const hourOf = (ms: number) => new Date(ms).toISOString().slice(0, 13).replace(/\D/g, "");
const countKey = (source: ErrorSource, ms: number) => `errors:${source}:${hourOf(ms)}`;

/** Name, code and last line only, without addresses or long numbers (phones, accounts). */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return "Unknown error";
  const code = "code" in err && typeof err.code === "string" ? ` ${err.code}` : "";
  const line = err.message.trim().split("\n").pop()?.trim() ?? "";
  return `${err.name}${code}: ${line}`
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/\+?\d{7,}/g, "[number]")
    .slice(0, 200);
}

export function recordError(source: ErrorSource, where: string, err: unknown): void {
  const now = Date.now();
  const entry: RecentError = {
    at: new Date(now).toISOString(),
    source,
    where: where.slice(0, 200),
    message: describeError(err),
  };
  try {
    const key = countKey(source, now);
    getRedis()
      .multi()
      .incr(key)
      .expire(key, KEEP_SEC)
      .lpush(RECENT_KEY, JSON.stringify(entry))
      .ltrim(RECENT_KEY, 0, RECENT_MAX - 1)
      .expire(RECENT_KEY, KEEP_SEC)
      .exec()
      .catch(() => undefined);
  } catch {
    // Redis is not configured or down: the console still has the error.
  }
}

export type ErrorSummary = {
  last24h: Record<ErrorSource, number>;
  last7d: Record<ErrorSource, number>;
  recent: RecentError[];
};

export async function errorSummary(recent = 10): Promise<ErrorSummary> {
  const redis = getRedis();
  const now = Date.now();
  const hours = Array.from({ length: 7 * 24 }, (_, i) => now - i * HOUR_MS);
  const [lists, rows] = await Promise.all([
    Promise.all(ERROR_SOURCES.map((s) => redis.mget(hours.map((h) => countKey(s, h))))),
    redis.lrange(RECENT_KEY, 0, recent - 1),
  ]);
  const sum = (n: number) =>
    Object.fromEntries(
      ERROR_SOURCES.map((s, i) => [
        s,
        lists[i]!.slice(0, n).reduce((total, v) => total + Number(v ?? 0), 0),
      ]),
    ) as Record<ErrorSource, number>;
  return {
    last24h: sum(24),
    last7d: sum(hours.length),
    recent: rows.map((r) => JSON.parse(r) as RecentError),
  };
}
