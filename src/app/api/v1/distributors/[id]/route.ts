import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { distributorInputSchema } from "@/modules/distributors/schema";
import {
  deleteDistributor,
  getDistributor,
  updateDistributor,
} from "@/modules/distributors/service";

type Params = { id: string };

export const GET = requirePermission<Params>(
  PERMS.distributor.read,
  async (_req, { params, user }) => ok(await getDistributor(user, params.id)),
);

export const PATCH = requirePermission<Params>(
  PERMS.distributor.manage,
  async (req, { params, user, meta }) => {
    const input = distributorInputSchema.parse(await readJson(req));
    return ok(await updateDistributor(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.distributor.manage,
  async (_req, { params, user, meta }) => {
    await deleteDistributor(user, params.id, meta);
    return ok(null);
  },
);
