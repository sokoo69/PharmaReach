import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { endDepotAssignment } from "@/modules/depots/service";

/** End a depot assignment today (history kept). */
export const POST = requirePermission<{ id: string }>(
  PERMS.depot.manage,
  async (_req, { params, user, meta }) => {
    await endDepotAssignment(user, params.id, meta);
    return ok(null);
  },
);
