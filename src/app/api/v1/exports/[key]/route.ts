import { getLocale } from "next-intl/server";
import { ok, requirePermission } from "@/lib/api";
import { exportFormatSchema } from "@/modules/exports/schema";
import { startExport } from "@/modules/exports/service";
import { fileResponse } from "../file-response";

/**
 * GET /api/v1/exports/[key]?format=CSV|XLSX|PDF&<the list's or report's filters>.
 * Small: the file itself. Large: 202 with the queued ExportJob (poll /exports/jobs/[id]).
 * The exporter checks its own permissions (the list's read permission, report:export for
 * reports); this wrapper only requires a signed-in tenant user.
 */
export const GET = requirePermission<{ key: string }>([], async (req, { params, user, meta }) => {
  const raw = Object.fromEntries(req.nextUrl.searchParams);
  const { format } = exportFormatSchema.parse(raw);
  delete raw.format;
  const result = await startExport(user, params.key, format, raw, await getLocale(), meta);
  if (result.kind === "job") return ok(result.job, undefined, { status: 202 });
  return fileResponse(result.file);
});
