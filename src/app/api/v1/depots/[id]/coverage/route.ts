import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { coverageInputSchema } from "@/modules/depots/schema";
import { setCoverage } from "@/modules/depots/service";

type Params = { id: string };

/** Replaces the org units this depot serves. */
export const PUT = requirePermission<Params>(
  PERMS.depot.manage,
  async (req, { params, user, meta }) => {
    const input = coverageInputSchema.parse(await readJson(req));
    return ok(await setCoverage(user, params.id, input, meta));
  },
);
