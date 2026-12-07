import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { importsQueue } from "@/lib/queue";
import { can } from "@/lib/rbac";
import { IMPORT_COLUMNS } from "./columns";
import { buildImportContext, importPermission } from "./context";
import { parseImportCsv } from "./parse";
import {
  PREVIEW_ERROR_LIMIT,
  type ImportDto,
  type ImportRow,
  type ImportStatus,
  type ImportType,
} from "./schema";
import { validateRows } from "./validate";

export function assertCanImport(user: SessionUser, type: ImportType): void {
  if (!can(user, importPermission(type))) {
    throw new AppError("FORBIDDEN", "You do not have permission to import these records");
  }
}

const select = {
  id: true,
  type: true,
  status: true,
  fileName: true,
  totalRows: true,
  validRows: true,
  processedRows: true,
  createdCount: true,
  failedCount: true,
  failureCode: true,
  createdAt: true,
  finishedAt: true,
  rows: true,
  processErrors: true,
} as const;

type Row = {
  id: string;
  type: ImportType;
  status: ImportStatus;
  fileName: string;
  totalRows: number;
  validRows: number;
  processedRows: number;
  createdCount: number;
  failedCount: number;
  failureCode: string | null;
  createdAt: Date;
  finishedAt: Date | null;
  rows: unknown;
  processErrors: unknown;
};

/** Upload errors, then rows that failed during processing; sorted by row number. */
export function errorRowsOf(job: { rows: unknown; processErrors: unknown }): ImportRow[] {
  const upload = (job.rows as ImportRow[]).filter((r) => r.errors.length);
  return [...upload, ...(job.processErrors as ImportRow[])].sort((a, b) => a.row - b.row);
}

function toDto(job: Row): ImportDto {
  const errors = errorRowsOf(job);
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    fileName: job.fileName,
    totalRows: job.totalRows,
    validRows: job.validRows,
    processedRows: job.processedRows,
    createdCount: job.createdCount,
    failedCount: job.failedCount,
    failureCode: job.failureCode,
    createdAt: job.createdAt.toISOString(),
    finishedAt: job.finishedAt?.toISOString() ?? null,
    columns: [...IMPORT_COLUMNS[job.type]],
    errorRows: errors.slice(0, PREVIEW_ERROR_LIMIT),
    errorRowCount: errors.length,
  };
}

/** Imports are private to the uploader (rows may hold data from their own file only). */
async function findOwn(user: SessionUser, id: string): Promise<Row> {
  const job = await db.importJob.findFirst({ where: { id, createdById: user.id }, select });
  if (!job) throw new AppError("NOT_FOUND", "Import not found");
  return job;
}

/** Parse + validate the file and keep it as a PREVIEW; nothing is created yet. */
export async function createImport(
  user: SessionUser,
  input: { type: ImportType; fileName: string; text: string; bytes: number },
  meta: RequestMeta,
): Promise<ImportDto> {
  assertCanImport(user, input.type);
  const parsed = parseImportCsv(input.type, input.text, input.bytes);
  const validated = validateRows(
    input.type,
    parsed,
    await buildImportContext(input.type, user, parsed),
  );
  const rows: ImportRow[] = validated.map(({ row, values, errors }) => ({ row, values, errors }));

  const job = await db.importJob.create({
    data: {
      type: input.type,
      fileName: input.fileName.slice(0, 200),
      createdById: user.id,
      totalRows: rows.length,
      validRows: rows.filter((r) => !r.errors.length).length,
      rows,
    },
    select,
  });
  await audit(user, meta, {
    entity: "ImportJob",
    entityId: job.id,
    action: "import.upload",
    after: {
      type: job.type,
      fileName: job.fileName,
      totalRows: job.totalRows,
      validRows: job.validRows,
    },
  });
  return toDto(job);
}

export async function getImport(user: SessionUser, id: string): Promise<ImportDto> {
  return toDto(await findOwn(user, id));
}

export async function listImports(user: SessionUser, type: ImportType): Promise<ImportDto[]> {
  const jobs = await db.importJob.findMany({
    where: { createdById: user.id, type },
    select,
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return jobs.map(toDto);
}

/** Queue the valid rows. Only a PREVIEW with valid rows can be confirmed, and only once. */
export async function confirmImport(
  user: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<ImportDto> {
  const job = await findOwn(user, id);
  assertCanImport(user, job.type);
  if (job.validRows === 0) {
    throw new AppError("VALIDATION", "No valid rows to import", { reason: "no_valid_rows" });
  }
  const claimed = await db.importJob.updateMany({
    where: { id, status: "PREVIEW" },
    data: { status: "QUEUED" },
  });
  if (claimed.count === 0) {
    throw new AppError("CONFLICT", "This import was already started", { reason: "not_preview" });
  }
  try {
    await importsQueue().add("import", { importId: id, tenantId: user.tenantId }, { jobId: id });
  } catch (err) {
    await db.importJob.update({ where: { id }, data: { status: "PREVIEW" } });
    console.error("[imports] queue unavailable", err);
    throw new AppError("INTERNAL", "The import queue is unavailable; try again shortly");
  }
  await audit(user, meta, {
    entity: "ImportJob",
    entityId: id,
    action: "import.confirm",
    after: { type: job.type, validRows: job.validRows },
  });
  return getImport(user, id);
}

/** Every row with an error, for the error CSV. */
export async function getImportErrors(
  user: SessionUser,
  id: string,
): Promise<{ type: ImportType; fileName: string; rows: ImportRow[] }> {
  const job = await findOwn(user, id);
  return { type: job.type, fileName: job.fileName, rows: errorRowsOf(job) };
}
