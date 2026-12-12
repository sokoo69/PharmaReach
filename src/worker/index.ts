/**
 * Background worker process: `npm run worker` (run it next to `npm run dev` / `npm start`).
 * Each job carries its tenantId; handlers run inside runWithTenant so the scoped db client applies.
 */
import { Worker } from "bullmq";
import { recordError } from "@/lib/error-log";
import {
  aiQueue,
  DELIVERY_SWEEP_EVERY_MS,
  notificationsQueue,
  QUEUES,
  redisConnection,
  REMINDER_SCHEDULES,
  remindersQueue,
  STOCK_ALERTS_SCHEDULE,
  stockAlertsQueue,
  type AiJobData,
  type ExportJobData,
  type ImportJobData,
  type NotificationJobData,
  type ReminderJobName,
  type StockAlertJobData,
} from "@/lib/queue";
import { processExport } from "@/modules/exports/service";
import { processImport } from "@/modules/imports/processor";
import { processDelivery, sweepDeliveries } from "@/modules/notifications/delivery";
import { runReminders } from "@/modules/reminders/service";
import { runStockAlertsForAll } from "@/modules/stock-alerts/service";
import { processExplanations } from "@/server/ai/service";

const workers = [
  new Worker<ImportJobData>(QUEUES.imports, (job) => processImport(job.data), {
    connection: redisConnection(true),
    // One import at a time keeps duplicate checks between concurrent imports consistent.
    concurrency: 1,
  }),
  new Worker<ExportJobData>(QUEUES.exports, (job) => processExport(job.data), {
    connection: redisConnection(true),
    concurrency: 2,
  }),
  new Worker<NotificationJobData>(
    QUEUES.notifications,
    async (job) => {
      if (job.name === "sweep") return void (await sweepDeliveries());
      return processDelivery(job.data, job.attemptsMade + 1 >= (job.opts.attempts ?? 1));
    },
    { connection: redisConnection(true), concurrency: 5 },
  ),
  new Worker<object, void, ReminderJobName>(QUEUES.reminders, (job) => runReminders(job.name), {
    connection: redisConnection(true),
    concurrency: 1,
  }),
  new Worker<StockAlertJobData>(
    QUEUES.stockAlerts,
    (job) => runStockAlertsForAll(job.data.tenantId),
    { connection: redisConnection(true), concurrency: 1 },
  ),
  new Worker<AiJobData>(QUEUES.ai, (job) => processExplanations(job.data), {
    connection: redisConnection(true),
    concurrency: 3,
  }),
];

// Registers (or updates) the daily scan; idempotent across worker restarts and replicas.
void stockAlertsQueue()
  .upsertJobScheduler("stock-alerts-daily", STOCK_ALERTS_SCHEDULE, { name: "daily", data: {} })
  .then(() => console.log("[worker] stock alerts scheduled daily at 07:00 Asia/Dhaka"))
  .catch((err) => console.error("[worker] could not schedule stock alerts", err));

void notificationsQueue()
  .upsertJobScheduler(
    "delivery-sweep",
    { every: DELIVERY_SWEEP_EVERY_MS },
    { name: "sweep", data: { deliveryId: "", tenantId: "" }, opts: { attempts: 1 } },
  )
  .catch((err) => console.error("[worker] could not schedule the delivery sweep", err));

for (const [name, pattern] of Object.entries(REMINDER_SCHEDULES) as [ReminderJobName, string][]) {
  void remindersQueue()
    .upsertJobScheduler(name, { pattern, tz: "Asia/Dhaka" }, { name, data: {} })
    .catch((err) => console.error(`[worker] could not schedule the ${name} reminder`, err));
}

for (const w of workers) {
  w.on("failed", (job, err) => {
    console.error(`[worker] ${w.name} job ${job?.id} failed:`, err);
    recordError("worker", w.name, err);
  });
  w.on("completed", (job) => console.log(`[worker] ${w.name} job ${job.id} done`));
}
console.log(`[worker] listening on: ${workers.map((w) => w.name).join(", ")}`);

async function shutdown(signal: string) {
  console.log(`[worker] ${signal}: finishing current jobs`);
  await Promise.all([
    ...workers.map((w) => w.close()),
    stockAlertsQueue().close(),
    notificationsQueue().close(),
    remindersQueue().close(),
    aiQueue().close(),
  ]);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
