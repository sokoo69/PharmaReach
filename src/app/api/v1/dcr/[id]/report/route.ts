import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { reportSchema } from "@/modules/dcr/schema";
import { saveReport } from "@/modules/dcr/report";

/** Save products detailed, doctor responses and notes of one's own open visit. */
export const PUT = requirePermission<{ id: string }>(
  PERMS.dcr.create,
  async (req, { params, user, meta }) => {
    const input = reportSchema.parse(await readJson(req));
    await saveReport(user, params.id, input, meta);
    return ok(null);
  },
);
