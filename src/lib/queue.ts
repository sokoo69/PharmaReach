import { Queue, type ConnectionOptions } from "bullmq";

/** Queue names (docs/ARCHITECTURE.md). Workers run in a separate process: src/worker/index.ts. */
export const QUEUES = {
  imports: "imports",
  stockAlerts: "stock-alerts",
  exports: "exports",
  notifications: "notifications",
  reminders: "reminders",
  ai: "ai",
} as const;

/** Every job carries its tenant; the worker runs the handler inside runWithTenant(tenantId). */
export type ImportJobData = { importId: string; tenantId: string };
/** One large export (src/modules/exports). */
export type ExportJobData = { exportId: string; tenantId: string };
/** Daily scan of every company (no tenantId) or one company on demand. */
export type StockAlertJobData = { tenantId?: string };

/** One email or SMS (src/modules/notifications). */
export type NotificationJobData = { deliveryId: string; tenantId: string };

/** Explanations of one MPO's suggestions (src/server/ai/service.ts). */
export type AiJobData = { mpoId: string; tenantId: string };

/** Reminders (src/modules/reminders), each for every company. Dhaka time. */
export const REMINDER_SCHEDULES = {
  occasions: "0 8 * * *",
  approvals: "0 9 * * *",
  plans: "30 9 * * *",
} as const;
export type ReminderJobName = keyof typeof REMINDER_SCHEDULES;

/** Re-queues deliveries that were stored while Redis was unreachable. */
export const DELIVERY_SWEEP_EVERY_MS = 10 * 60_000;

/** Every day at 07:00 Dhaka time, before depots open. */
export const STOCK_ALERTS_SCHEDULE = { pattern: "0 7 * * *", tz: "Asia/Dhaka" } as const;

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

const globalForQueues = globalThis as unknown as {
  importsQueue?: Queue<ImportJobData>;
  stockAlertsQueue?: Queue<StockAlertJobData>;
  exportsQueue?: Queue<ExportJobData>;
  notificationsQueue?: Queue<NotificationJobData>;
  remindersQueue?: Queue<object, void, ReminderJobName>;
  aiQueue?: Queue<AiJobData>;
};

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

export function stockAlertsQueue(): Queue<StockAlertJobData> {
  globalForQueues.stockAlertsQueue ??= new Queue<StockAlertJobData>(QUEUES.stockAlerts, {
    connection: redisConnection(),
    defaultJobOptions: {
      // Safe to retry: the scan is idempotent.
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
      removeOnComplete: { age: 30 * 24 * 3600, count: 100 },
      removeOnFail: { age: 30 * 24 * 3600 },
    },
  });
  return globalForQueues.stockAlertsQueue;
}

export function exportsQueue(): Queue<ExportJobData> {
  globalForQueues.exportsQueue ??= new Queue<ExportJobData>(QUEUES.exports, {
    connection: redisConnection(),
    defaultJobOptions: {
      // A failed export is marked FAILED on its job row; the user simply exports again.
      attempts: 1,
      removeOnComplete: { age: 7 * 24 * 3600, count: 1000 },
      removeOnFail: { age: 30 * 24 * 3600 },
    },
  });
  return globalForQueues.exportsQueue;
}

export function notificationsQueue(): Queue<NotificationJobData> {
  globalForQueues.notificationsQueue ??= new Queue<NotificationJobData>(QUEUES.notifications, {
    connection: redisConnection(),
    defaultJobOptions: {
      attempts: 4,
      backoff: { type: "exponential", delay: 30_000 },
      // The outcome is kept on NotificationDelivery.
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
  return globalForQueues.notificationsQueue;
}

export function remindersQueue(): Queue<object, void, ReminderJobName> {
  globalForQueues.remindersQueue ??= new Queue<object, void, ReminderJobName>(QUEUES.reminders, {
    connection: redisConnection(),
    defaultJobOptions: {
      // Safe to retry: every reminder carries a dedupeKey.
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
      removeOnComplete: { age: 30 * 24 * 3600, count: 100 },
      removeOnFail: { age: 30 * 24 * 3600 },
    },
  });
  return globalForQueues.remindersQueue;
}

export function aiQueue(): Queue<AiJobData> {
  globalForQueues.aiQueue ??= new Queue<AiJobData>(QUEUES.ai, {
    connection: redisConnection(),
    defaultJobOptions: {
      // Safe to retry: only texts that are still missing are asked for.
      attempts: 3,
      backoff: { type: "exponential", delay: 10_000 },
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
  return globalForQueues.aiQueue;
}
