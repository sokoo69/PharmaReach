import { getRedis } from "./redis";

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSec: number };

// INCR + set expiry on first hit, atomically. Returns [count, ttl].
const SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return { count, redis.call("TTL", KEYS[1]) }
`;

/** Fixed-window counter. Each call consumes one attempt. */
export async function consume(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult> {
  const [count, ttl] = (await getRedis().eval(SCRIPT, 1, `rl:${key}`, windowSec)) as [
    number,
    number,
  ];
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec: ttl > 0 ? ttl : windowSec,
  };
}

export async function reset(key: string): Promise<void> {
  await getRedis().del(`rl:${key}`);
}
