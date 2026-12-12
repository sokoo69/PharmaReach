import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { translatorFor } from "@/lib/i18n/translator";
import type { Permission } from "@/lib/permissions";
import { exportsQueue, type ExportJobData } from "@/lib/queue";
import { canAll } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import { runWithTenant } from "@/lib/tenant-context";
import { assertPlanAllows } from "@/modules/billing/access";
import { loadUserAccess } from "@/modules/auth/service/access";
import { exporterFor, type Exporter } from "./registry";
import {
  EXPORT_TTL_HOURS,
  SYNC_EXPORT_ROWS,
  type ExportFormatKey,
  type ExportJobDto,
} from "./schema";
import { CONTENT_TYPES, EXTENSIONS, writeFile, type ExportTable } from "./writers";

/**
 * Generic export (docs/ARCHITECTURE.md "Exports"): the exporter's own filters and permissions,
 * the viewer's scope as on screen. Small exports are returned at once; larger ones become an
 * ExportJob built by the worker, downloadable by its creator only until it expires. Every export
 * is audited (who took which data out).
 */

export type ExportFile = { bytes: Uint8Array; fileName: string; contentType: string };

function requireExporter(viewer: SessionUser, key: string): Exporter {
  const exporter = exporterFor(key);
  if (!exporter) throw new AppError("NOT_FOUND", "Unknown export");
  if (!canAll(viewer, exporter.permissions as Permission[]))
    throw new AppError("FORBIDDEN", "Export not allowed");
  return exporter;
}

const fileNameOf = (key: string, format: ExportFormatKey) =>
  `${key.replace(/^report\./, "")}-${dhakaDate(new Date())}.${EXTENSIONS[format]}`;

async function buildTable(
  viewer: SessionUser,
  exporter: Exporter,
  params: Record<string, unknown>,
  locale: string,
): Promise<ExportTable> {
  const t = translatorFor(locale);
  const data = await exporter.build(viewer, params, t);
  return {
    title: t(exporter.title),
    subtitle: data.subtitle ?? null,
    columns: exporter.columns.map((c) => ({ header: t(c.header), type: c.type })),
    rows: data.rows,
    totals: data.totals ?? null,
    locale,
    labels: {
      generated: t("exports.generated"),
      page: t("exports.page"),
      total: t("reports.total"),
    },
    generatedAt: new Date(),
  };
}

export type StartResult = { kind: "file"; file: ExportFile } | { kind: "job"; job: ExportJobDto };

export async function startExport(
  viewer: SessionUser,
  key: string,
  format: ExportFormatKey,
  raw: Record<string, unknown>,
  locale: string,
  meta: RequestMeta,
): Promise<StartResult> {
  // A support view shows screens; taking the company's data out is not part of it.
  if (viewer.impersonation) throw new AppError("READ_ONLY", "No exports in a support view");
  const exporter = requireExporter(viewer, key);
  await assertPlanAllows(exporter.permissions);
  const params = exporter.parse(raw);
  const count = exporter.count ? await exporter.count(viewer, params) : 0;

  if (count > SYNC_EXPORT_ROWS) {
    const job = await db.exportJob.create({
      data: {
        createdById: viewer.id,
        key,
        format,
        params: JSON.parse(JSON.stringify(params)),
        locale,
      },
    });
    await audit(viewer, meta, {
      entity: "ExportJob",
      entityId: job.id,
      action: "export.queue",
      after: { key, format, params: job.params, rows: count },
    });
    await exportsQueue().add("export", { exportId: job.id, tenantId: viewer.tenantId });
    return { kind: "job", job: toDto(job) };
  }

  const table = await buildTable(viewer, exporter, params, locale);
  const bytes = await writeFile(format, table);
  await audit(viewer, meta, {
    entity: "Export",
    entityId: key,
    action: "export.download",
    after: { key, format, params: JSON.parse(JSON.stringify(params)), rows: table.rows.length },
  });
  return {
    kind: "file",
    file: { bytes, fileName: fileNameOf(key, format), contentType: CONTENT_TYPES[format] },
  };
}

type JobRow = Awaited<ReturnType<typeof db.exportJob.create>>;

function toDto(j: JobRow): ExportJobDto {
  return {
    id: j.id,
    key: j.key,
    format: j.format,
    status: j.status,
    rowCount: j.rowCount,
    fileName: j.fileName,
    failureCode: j.failureCode,
    createdAt: j.createdAt.toISOString(),
    finishedAt: j.finishedAt?.toISOString() ?? null,
    expiresAt: j.expiresAt?.toISOString() ?? null,
  };
}

/** The viewer's own export job; others' look like they do not exist. */
async function ownJob(viewer: SessionUser, id: string): Promise<JobRow> {
  const job = await db.exportJob.findFirst({ where: { id, createdById: viewer.id } });
  if (!job) throw new AppError("NOT_FOUND", "Not found");
  return job;
}

export async function getExportJob(viewer: SessionUser, id: string): Promise<ExportJobDto> {
  return toDto(await ownJob(viewer, id));
}

export async function listMyExports(viewer: SessionUser): Promise<ExportJobDto[]> {
  const rows = await db.exportJob.findMany({
    where: { createdById: viewer.id },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return rows.map(toDto);
}

export async function downloadExport(
  viewer: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<ExportFile> {
  const job = await ownJob(viewer, id);
  if (job.status !== "DONE" || !job.fileKey)
    throw new AppError("CONFLICT", "Export not ready", { reason: "not_ready" });
  if (job.expiresAt && job.expiresAt < new Date())
    throw new AppError("CONFLICT", "Export expired", { reason: "expired" });
  // Permissions may have changed since the job was queued.
  requireExporter(viewer, job.key);
  const file = await storage().get(job.fileKey);
  if (!file) throw new AppError("CONFLICT", "Export expired", { reason: "expired" });
  await audit(viewer, meta, {
    entity: "ExportJob",
    entityId: job.id,
    action: "export.download",
    after: { key: job.key, format: job.format, rows: job.rowCount },
  });
  return {
    bytes: file.bytes,
    fileName: job.fileName ?? fileNameOf(job.key, job.format),
    contentType: CONTENT_TYPES[job.format],
  };
}

// ── Worker ──────────────────────────────────────────────────────────────────────────────────────

async function purgeExpired(): Promise<void> {
  const expired = await db.exportJob.findMany({
    where: { status: "DONE", expiresAt: { lt: new Date() }, fileKey: { not: null } },
    select: { id: true, fileKey: true },
    take: 100,
  });
  for (const e of expired) {
    await storage()
      .delete(e.fileKey!)
      .catch(() => undefined);
    await db.exportJob.update({ where: { id: e.id }, data: { fileKey: null } });
  }
}

const fail = (id: string, failureCode: string) =>
  db.exportJob.update({
    where: { id },
    data: { status: "FAILED", failureCode, finishedAt: new Date() },
  });

/** BullMQ handler: builds the file with the requester's current rights. */
export async function processExport({ exportId, tenantId }: ExportJobData): Promise<void> {
  await runWithTenant(tenantId, async () => {
    const job = await db.exportJob.findFirst({
      where: { id: exportId, status: { in: ["QUEUED", "RUNNING"] } },
    });
    if (!job) return;
    const access = await loadUserAccess(job.createdById);
    if (!access || access.claims.tenantId !== tenantId) return void (await fail(job.id, "access"));
    const viewer: SessionUser = {
      id: job.createdById,
      tenantId,
      roleIds: access.claims.roleIds,
      permissions: access.claims.permissions,
      isSuperAdmin: access.claims.isSuperAdmin,
      name: access.profile.name,
      email: access.profile.email,
    } as SessionUser;
    const exporter = exporterFor(job.key);
    if (!exporter || !canAll(viewer, exporter.permissions as Permission[]))
      return void (await fail(job.id, "permission"));

    await db.exportJob.update({
      where: { id: job.id },
      data: { status: "RUNNING", startedAt: new Date() },
    });
    try {
      const params = exporter.parse(job.params as Record<string, unknown>);
      const table = await buildTable(viewer, exporter, params, job.locale);
      const bytes = await writeFile(job.format, table);
      const ext = EXTENSIONS[job.format];
      const fileKey = `exports/${tenantId}/${job.id}.${ext}`;
      await storage().put(fileKey, bytes, CONTENT_TYPES[job.format]);
      await db.exportJob.update({
        where: { id: job.id },
        data: {
          status: "DONE",
          rowCount: table.rows.length,
          fileKey,
          fileName: fileNameOf(job.key, job.format),
          finishedAt: new Date(),
          expiresAt: new Date(Date.now() + EXPORT_TTL_HOURS * 3600_000),
        },
      });
    } catch (err) {
      console.error("[exports] failed", job.id, err);
      await fail(job.id, "error");
      return;
    }
    await purgeExpired().catch(() => undefined);
  });
}
