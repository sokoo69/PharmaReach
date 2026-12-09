/**
 * Background worker process: `npm run worker` (run it next to `npm run dev` / `npm start`).
 * Each job carries its tenantId; handlers run inside runWithTenant so the scoped db client applies.
 */
import { Worker } from "bullmq";
import {
  QUEUES,
  redisConnection,
  STOCK_ALERTS_SCHEDULE,
  stockAlertsQueue,
  type ExportJobData,
  type ImportJobData,
  type StockAlertJobData,
} from "@/lib/queue";
import { processExport } from "@/modules/exports/service";
import { processImport } from "@/modules/imports/processor";
import { runStockAlertsForAll } from "@/modules/stock-alerts/service";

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
  new Worker<StockAlertJobData>(
    QUEUES.stockAlerts,
    (job) => runStockAlertsForAll(job.data.tenantId),
    { connection: redisConnection(true), concurrency: 1 },
  ),
];

// Registers (or updates) the daily scan; idempotent across worker restarts and replicas.
void stockAlertsQueue()
  .upsertJobScheduler("stock-alerts-daily", STOCK_ALERTS_SCHEDULE, { name: "daily", data: {} })
  .then(() => console.log("[worker] stock alerts scheduled daily at 07:00 Asia/Dhaka"))
  .catch((err) => console.error("[worker] could not schedule stock alerts", err));

for (const w of workers) {
  w.on("failed", (job, err) => console.error(`[worker] ${w.name} job ${job?.id} failed:`, err));
  w.on("completed", (job) => console.log(`[worker] ${w.name} job ${job.id} done`));
}
console.log(`[worker] listening on: ${workers.map((w) => w.name).join(", ")}`);

async function shutdown(signal: string) {
  console.log(`[worker] ${signal}: finishing current jobs`);
  await Promise.all([...workers.map((w) => w.close()), stockAlertsQueue().close()]);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
