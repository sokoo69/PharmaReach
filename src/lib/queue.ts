import { Queue, type ConnectionOptions } from "bullmq";

/** Queue names (docs/ARCHITECTURE.md). Workers run in a separate process: src/worker/index.ts. */
export const QUEUES = { imports: "imports" } as const;

/** Every job carries its tenant; the worker runs the handler inside runWithTenant(tenantId). */
export type ImportJobData = { importId: string; tenantId: string };

/**
 * BullMQ bundles its own ioredis, so it gets plain connection options parsed from REDIS_URL
 * (redis:// or rediss:// for TLS).
 */
export function redisConnection(forWorker = false): ConnectionOptions {
  const raw = process.env.REDIS_URL;
  if (!raw) throw new Error("REDIS_URL is not set");
  const url = new URL(raw);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    tls: url.protocol === "rediss:" ? {} : undefined,
    // Workers must block forever on Redis; producers (API routes) should fail fast instead.
    maxRetriesPerRequest: forWorker ? null : 1,
    connectTimeout: 2000,
  };
}

const globalForQueues = globalThis as unknown as { importsQueue?: Queue<ImportJobData> };

export function importsQueue(): Queue<ImportJobData> {
  globalForQueues.importsQueue ??= new Queue<ImportJobData>(QUEUES.imports, {
    connection: redisConnection(),
    defaultJobOptions: {
      // Not retried automatically: a partial run is reported and the file can be uploaded again
      // (rows already created are then skipped as duplicates).
      attempts: 1,
      removeOnComplete: { age: 7 * 24 * 3600, count: 1000 },
      removeOnFail: { age: 30 * 24 * 3600 },
    },
  });
  return globalForQueues.importsQueue;
}
