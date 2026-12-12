// Platform (super admin): database, Redis, queues and errors. Every part can fail on its own.
import type { Queue } from "bullmq";
import { unscopedDb } from "@/lib/db";
import { errorSummary, describeError } from "@/lib/error-log";
import {
  aiQueue,
  exportsQueue,
  importsQueue,
  notificationsQueue,
  remindersQueue,
  stockAlertsQueue,
} from "@/lib/queue";
import { getRedis } from "@/lib/redis";
import type { QueueHealth, SystemHealth } from "./schema";

const TIMEOUT_MS = 3000;
const DAY_MS = 86_400_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function ping(check: () => Promise<unknown>): Promise<{ ok: boolean; ms: number }> {
  const start = performance.now();
  const ok = await withTimeout(check()).then(
    () => true,
    () => false,
  );
  return { ok, ms: Math.round(performance.now() - start) };
}

const queues = (): Queue[] =>
  [
    notificationsQueue(),
    remindersQueue(),
    stockAlertsQueue(),
    importsQueue(),
    exportsQueue(),
    aiQueue(),
  ] as unknown as Queue[];

type Failed = SystemHealth["failedJobs"];

async function readQueue(queue: Queue): Promise<{ health: QueueHealth; failed: Failed }> {
  try {
    const [counts, workers, failed] = await withTimeout(
      Promise.all([
        queue.getJobCounts("waiting", "active", "delayed", "failed", "completed"),
        queue.getWorkersCount(),
        queue.getFailed(0, 4),
      ]),
    );
    return {
      health: {
        name: queue.name,
        counts: {
          waiting: counts.waiting ?? 0,
          active: counts.active ?? 0,
          delayed: counts.delayed ?? 0,
          failed: counts.failed ?? 0,
          completed: counts.completed ?? 0,
        },
        workers,
      },
      failed: failed.map((j) => ({
        queue: queue.name,
        name: j.name,
        // The same masking as the error log: job errors can quote what they were sending.
        reason: describeError(new Error(j.failedReason ?? "")),
        at: new Date(j.finishedOn ?? j.timestamp).toISOString(),
      })),
    };
  } catch {
    return { health: { name: queue.name, counts: null, workers: 0 }, failed: [] };
  }
}

export async function systemHealth(): Promise<SystemHealth> {
  const since = new Date(Date.now() - DAY_MS);
  const [database, redis] = await Promise.all([
    ping(() => unscopedDb.$queryRaw`SELECT 1`),
    ping(() => getRedis().ping()),
  ]);
  const [read, errors, messages, imports, exports] = await Promise.all([
    redis.ok
      ? Promise.all(queues().map(readQueue))
      : queues().map((q) => ({
          health: { name: q.name, counts: null, workers: 0 },
          failed: [] as Failed,
        })),
    redis.ok ? withTimeout(errorSummary()).catch(() => null) : null,
    unscopedDb.notificationDelivery.count({
      where: { status: "FAILED", createdAt: { gte: since } },
    }),
    unscopedDb.importJob.count({ where: { status: "FAILED", createdAt: { gte: since } } }),
    unscopedDb.exportJob.count({ where: { status: "FAILED", createdAt: { gte: since } } }),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    database,
    redis,
    queues: read.map((r) => r.health),
    failedJobs: read
      .flatMap((r) => r.failed)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 10),
    errors,
    failed24h: { messages, imports, exports },
  };
}
