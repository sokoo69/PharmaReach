import { requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS, TEMPLATE_EXAMPLE } from "@/modules/imports/columns";
import { importTypeSchema } from "@/modules/imports/schema";
import { assertCanImport } from "@/modules/imports/service";

/** Header row + one example row (replace it with real data). Columns are a fixed file format. */
export const GET = requirePermission([], async (req, { user }) => {
  const type = importTypeSchema.parse(req.nextUrl.searchParams.get("type"));
  assertCanImport(user, type);
  const columns = IMPORT_COLUMNS[type];
  const csv = toCsv([[...columns], columns.map((c) => TEMPLATE_EXAMPLE[type][c] ?? "")]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${type.toLowerCase()}-import-template.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
