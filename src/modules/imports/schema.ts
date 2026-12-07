import { z } from "zod";

export const IMPORT_TYPES = ["DOCTOR", "PHARMACY", "SALES"] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];
export type ImportStatus = "PREVIEW" | "QUEUED" | "PROCESSING" | "DONE" | "FAILED";

export const importTypeSchema = z.enum(IMPORT_TYPES);

/** Row-level problem codes; translated in the UI and the error CSV (imports.codes.*). */
export const ROW_ERROR_CODES = [
  "required",
  "invalid",
  "invalid_date",
  "invalid_hours",
  "unknown_territory",
  "out_of_scope",
  "duplicate_in_file",
  "duplicate_existing",
  "credit_forbidden",
  "unknown_distributor",
  "unknown_product",
  "future_date",
] as const;
export type RowErrorCode = (typeof ROW_ERROR_CODES)[number];

/** File-level rejections at upload (AppError details.reason). */
export const FILE_ERROR_CODES = [
  "missing_columns",
  "empty_file",
  "too_many_rows",
  "file_too_large",
  "not_csv",
] as const;

/** Job-level failures (ImportJob.failureCode). */
export const FAILURE_CODES = ["uploader_access", "permission", "internal"] as const;

export type RowError = { column: string; code: RowErrorCode };

/** Spreadsheet row number (header = row 1), the raw cells, and problems found. */
export type ImportRow = { row: number; values: Record<string, string>; errors: RowError[] };

export type ImportDto = {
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
  createdAt: string;
  finishedAt: string | null;
  columns: string[];
  /** Upload and processing errors, capped for display; the error CSV has all of them. */
  errorRows: ImportRow[];
  errorRowCount: number;
};

/** Error rows shown in the preview; the downloadable error CSV has every row. */
export const PREVIEW_ERROR_LIMIT = 200;
