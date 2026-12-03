import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { resolveAlert } from "@/modules/samples/alerts";
import { alertResolveSchema } from "@/modules/samples/schema";

/** Close an open alert with a note. */
export const POST = requirePermission<{ id: string }>(
  PERMS.sample.reconcile,
  async (req, { params, user, meta }) => {
    const { note } = alertResolveSchema.parse(await readJson(req));
    return ok(await resolveAlert(user, params.id, note, meta));
  },
);
