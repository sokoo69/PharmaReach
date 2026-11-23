import { ok, requirePermission } from "@/lib/api";
import { confirmImport } from "@/modules/imports/service";

/** Queue the valid rows of a PREVIEW (permission for the import type checked in the service). */
export const POST = requirePermission<{ id: string }>([], async (_req, { params, user, meta }) =>
  ok(await confirmImport(user, params.id, meta)),
);
