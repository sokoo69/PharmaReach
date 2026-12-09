import { requirePermission } from "@/lib/api";
import { downloadExport } from "@/modules/exports/service";
import { fileResponse } from "../../../file-response";

/** The finished file of the caller's own export job (until it expires). */
export const GET = requirePermission<{ id: string }>([], async (_req, { params, user, meta }) =>
  fileResponse(await downloadExport(user, params.id, meta)),
);
