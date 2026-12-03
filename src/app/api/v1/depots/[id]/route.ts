import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { depotInputSchema } from "@/modules/depots/schema";
import { deleteDepot, getDepot, updateDepot } from "@/modules/depots/service";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.depot.read, async (_req, { params, user }) =>
  ok(await getDepot(user, params.id)),
);

export const PATCH = requirePermission<Params>(
  PERMS.depot.manage,
  async (req, { params, user, meta }) => {
    const input = depotInputSchema.parse(await readJson(req));
    return ok(await updateDepot(user, params.id, input, meta));
  },
);

/** Soft delete; refused while the depot has stock or active distributors. */
export const DELETE = requirePermission<Params>(
  PERMS.depot.manage,
  async (_req, { params, user, meta }) => {
    await deleteDepot(user, params.id, meta);
    return ok(null);
  },
);
