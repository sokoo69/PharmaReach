import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { depotAssignSchema } from "@/modules/depots/schema";
import { assignToDepot } from "@/modules/depots/service";

/** Assign a person (Depot Manager or staff) to this depot from a date; closes their old row. */
export const POST = requirePermission<{ id: string }>(
  PERMS.depot.manage,
  async (req, { params, user, meta }) => {
    const input = depotAssignSchema.parse(await readJson(req));
    return ok(await assignToDepot(user, params.id, input, meta));
  },
);
