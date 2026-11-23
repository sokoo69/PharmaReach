import { ok, requirePermission } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { importTypeSchema } from "@/modules/imports/schema";
import { assertCanImport, createImport, listImports } from "@/modules/imports/service";

// The permission depends on the import type (doctor:create / pharmacy:create): checked inside.
const ANY_SIGNED_IN = [] as const;

/** The signed-in user's recent imports of one type. */
export const GET = requirePermission(ANY_SIGNED_IN, async (req, { user }) => {
  const type = importTypeSchema.parse(req.nextUrl.searchParams.get("type"));
  assertCanImport(user, type);
  return ok(await listImports(user, type));
});

/** multipart/form-data: type, file (.csv). Returns the PREVIEW with row-level errors. */
export const POST = requirePermission(ANY_SIGNED_IN, async (req, { user, meta }) => {
  const form = await req.formData().catch(() => {
    throw new AppError("VALIDATION", "Send the file as multipart/form-data");
  });
  const type = importTypeSchema.parse(form.get("type"));
  const file = form.get("file");
  if (!(file instanceof File))
    throw new AppError("VALIDATION", "Choose a CSV file", { field: "file" });
  if (!/\.csv$/i.test(file.name) && !/csv|text\/plain|excel/i.test(file.type)) {
    throw new AppError("VALIDATION", "Only CSV files can be imported", { reason: "not_csv" });
  }
  const dto = await createImport(
    user,
    { type, fileName: file.name, text: await file.text(), bytes: file.size },
    meta,
  );
  return ok(dto, undefined, { status: 201 });
});
