/**
 * Background worker process: `npm run worker` (run it next to `npm run dev` / `npm start`).
 * Each job carries its tenantId; handlers run inside runWithTenant so the scoped db client applies.
 */
import { Worker } from "bullmq";
import { QUEUES, redisConnection, type ImportJobData } from "@/lib/queue";
import { processImport } from "@/modules/imports/processor";

const workers = [
  new Worker<ImportJobData>(QUEUES.imports, (job) => processImport(job.data), {
    connection: redisConnection(true),
    // One import at a time keeps duplicate checks between concurrent imports consistent.
    concurrency: 1,
  }),
];

for (const w of workers) {
  w.on("failed", (job, err) => console.error(`[worker] ${w.name} job ${job?.id} failed:`, err));
  w.on("completed", (job) => console.log(`[worker] ${w.name} job ${job.id} done`));
}
console.log(`[worker] listening on: ${workers.map((w) => w.name).join(", ")}`);

async function shutdown(signal: string) {
  console.log(`[worker] ${signal}: finishing current jobs`);
  await Promise.all(workers.map((w) => w.close()));
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
