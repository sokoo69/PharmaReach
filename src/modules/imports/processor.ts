/**
 * Worker side of CSV import (runs in src/worker, not in Next.js). Re-validates the rows that were
 * valid at upload (data may have changed since), inserts them in chunks with one audit row each,
 * and records progress so the UI can poll.
 */
import { auditMany, type AuditInput } from "@/lib/audit";
import { dayToDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { runWithTenant } from "@/lib/tenant-context";
import type { ImportJobData } from "@/lib/queue";
import { loadUserAccess } from "@/modules/auth/service/access";
import { doctorCreateData } from "@/modules/doctors/service";
import type { DoctorData } from "@/modules/doctors/schema";
import { pharmacyCreateData } from "@/modules/pharmacies/service";
import type { PharmacyData } from "@/modules/pharmacies/schema";
import { buildImportContext, importPermission, type ImportActor } from "./context";
import type { ImportRow, ImportType } from "./schema";
import { validateRows, type SaleData, type ValidatedRow } from "./validate";

const CHUNK = 200;

const AUDIT = {
  DOCTOR: { entity: "Doctor", action: "doctor.import" },
  PHARMACY: { entity: "Pharmacy", action: "pharmacy.import" },
  SALES: { entity: "SalesImport", action: "sales.import" },
} as const;

async function fail(importId: string, failureCode: string): Promise<void> {
  await db.importJob.update({
    where: { id: importId },
    data: { status: "FAILED", failureCode, finishedAt: new Date() },
  });
}

/** Inserts one chunk (a single multi-row INSERT, so all or nothing) and returns ids in row order. */
async function insertChunk(
  type: ImportType,
  rows: ValidatedRow[],
  ctx: { importId: string; actorId: string },
): Promise<string[]> {
  if (type === "DOCTOR") {
    const created = await db.doctor.createManyAndReturn({
      data: rows.map((r) => doctorCreateData(r.record!.data as DoctorData)),
      select: { id: true },
    });
    return created.map((c) => c.id);
  }
  if (type === "PHARMACY") {
    const created = await db.pharmacy.createManyAndReturn({
      data: rows.map((r) => pharmacyCreateData(r.record!.data as PharmacyData)),
      select: { id: true },
    });
    return created.map((c) => c.id);
  }
  const created = await db.salesImport.createManyAndReturn({
    data: rows.map((r) => {
      const d = r.record!.data as SaleData;
      return {
        importJobId: ctx.importId,
        invoiceNo: d.invoiceNo,
        invoiceDate: dayToDate(d.invoiceDate),
        distributorId: d.distributorId,
        territoryId: d.territoryId,
        productId: d.productId,
        qty: d.qty,
        value: d.value,
        createdById: ctx.actorId,
      };
    }),
    select: { id: true },
  });
  return created.map((c) => c.id);
}

async function run(importId: string, tenantId: string): Promise<void> {
  const job = await db.importJob.findFirst({
    where: { id: importId, status: { in: ["QUEUED", "PROCESSING"] } },
    select: { id: true, type: true, rows: true, createdById: true },
  });
  if (!job) return; // already finished or removed

  // The uploader's current rights: a user disabled or demoted since upload cannot import.
  const access = await loadUserAccess(job.createdById);
  if (!access || access.claims.tenantId !== tenantId) return fail(importId, "uploader_access");
  const actor: ImportActor = {
    id: job.createdById,
    tenantId,
    permissions: access.claims.permissions,
  };
  if (!can(actor, importPermission(job.type))) return fail(importId, "permission");

  await db.importJob.update({
    where: { id: importId },
    data: {
      status: "PROCESSING",
      startedAt: new Date(),
      processedRows: 0,
      createdCount: 0,
      failedCount: 0,
    },
  });

  const candidates = (job.rows as ImportRow[]).filter((r) => !r.errors.length);
  const validated = validateRows(
    job.type,
    candidates,
    await buildImportContext(job.type, actor, candidates),
  );
  const failed: ImportRow[] = validated
    .filter((r) => !r.record)
    .map(({ row, values, errors }) => ({ row, values, errors }));
  const good = validated.filter((r) => r.record);

  const meta = { ip: "worker", userAgent: `csv-import:${importId}` };
  const { entity, action } = AUDIT[job.type];
  let created = 0;

  for (let i = 0; i < good.length; i += CHUNK) {
    const chunk = good.slice(i, i + CHUNK);
    const ids = await insertChunk(job.type, chunk, { importId, actorId: actor.id });
    const audits: AuditInput[] = ids.map((id, k) => ({
      entity,
      entityId: id,
      action,
      after: { ...chunk[k].values, importId, row: chunk[k].row },
    }));
    await auditMany(actor, meta, audits);
    created += ids.length;
    await db.importJob.update({
      where: { id: importId },
      data: { processedRows: failed.length + created, createdCount: created },
    });
  }

  await db.importJob.update({
    where: { id: importId },
    data: {
      status: "DONE",
      processedRows: candidates.length,
      createdCount: created,
      failedCount: failed.length,
      processErrors: failed,
      finishedAt: new Date(),
    },
  });
}

/** BullMQ handler. Unexpected errors mark the import FAILED and are rethrown for the job log. */
export async function processImport({ importId, tenantId }: ImportJobData): Promise<void> {
  await runWithTenant(tenantId, async () => {
    try {
      await run(importId, tenantId);
    } catch (err) {
      await fail(importId, "internal").catch(() => undefined);
      throw err;
    }
  });
}
