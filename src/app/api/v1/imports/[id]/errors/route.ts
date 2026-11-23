import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS } from "@/modules/imports/columns";
import { ROW_ERROR_CODES, type RowErrorCode } from "@/modules/imports/schema";
import { getImportErrors } from "@/modules/imports/service";

/**
 * Failed rows in the original columns plus "row" and a translated "errors" column, so the user can
 * fix them and upload this file again.
 */
export const GET = requirePermission<{ id: string }>([], async (_req, { params, user }) => {
  const [{ type, fileName, rows }, t] = await Promise.all([
    getImportErrors(user, params.id),
    getTranslations("imports"),
  ]);
  const columns = IMPORT_COLUMNS[type];
  const message = (code: RowErrorCode) =>
    ROW_ERROR_CODES.includes(code) ? t(`codes.${code}`) : code;
  const csv = toCsv([
    [...columns, "row", "errors"],
    ...rows.map((r) => [
      ...columns.map((c) => r.values[c] ?? ""),
      String(r.row),
      r.errors.map((e) => `${e.column}: ${message(e.code)}`).join("; "),
    ]),
  ]);
  const base =
    fileName
      .replace(/\.csv$/i, "")
      .replace(/[^\w.-]+/g, "_")
      .slice(0, 80) || "import";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}-errors.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
