import { Redis } from "ioredis";

const globalForRedis = globalThis as unknown as { redis?: Redis };

function createRedis(): Redis {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set");
  // Commands fail after one reconnect attempt instead of hanging while Redis is down.
  const redis = new Redis(url, { maxRetriesPerRequest: 1, connectTimeout: 2000 });
  redis.on("error", (err: Error) => console.error("[redis]", err.message));
  return redis;
}

/** Shared Redis connection (server only). */
export function getRedis(): Redis {
  if (!globalForRedis.redis) globalForRedis.redis = createRedis();
  return globalForRedis.redis;
}
