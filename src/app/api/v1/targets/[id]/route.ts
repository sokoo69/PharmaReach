import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { targetUpdateSchema } from "@/modules/targets/schema";
import { deleteTarget, updateTarget } from "@/modules/targets/service";

type Params = { id: string };

/** New annual figures / weights; the months are split again. */
export const PUT = requirePermission<Params>(
  PERMS.target.manage,
  async (req, { params, user, meta }) => {
    const input = targetUpdateSchema.parse(await readJson(req));
    return ok(await updateTarget(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.target.manage,
  async (_req, { params, user, meta }) => {
    await deleteTarget(user, params.id, meta);
    return ok({ id: params.id });
  },
);
