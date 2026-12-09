import { z } from "zod";

export const EXPORT_FORMATS = ["CSV", "XLSX", "PDF"] as const;
export type ExportFormatKey = (typeof EXPORT_FORMATS)[number];

export const exportFormatSchema = z.object({
  format: z
    .string()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(EXPORT_FORMATS)),
});

/** Exports with more rows than this are built in the background. */
export const SYNC_EXPORT_ROWS = 2000;
/** How long a background export file stays downloadable. */
export const EXPORT_TTL_HOURS = 24;

export type ExportJobStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED";
export type ExportJobDto = {
  id: string;
  key: string;
  format: ExportFormatKey;
  status: ExportJobStatus;
  rowCount: number | null;
  fileName: string | null;
  failureCode: string | null;
  createdAt: string;
  finishedAt: string | null;
  expiresAt: string | null;
};
