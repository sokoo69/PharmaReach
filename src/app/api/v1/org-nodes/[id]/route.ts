import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { orgNodeUpdateSchema } from "@/modules/org/schema";
import { deleteOrgNode, updateOrgNode } from "@/modules/org/service";

type Params = { id: string };

export const PATCH = requirePermission<Params>(
  PERMS.org.manage,
  async (req, { params, user, meta }) => {
    const input = orgNodeUpdateSchema.parse(await readJson(req));
    return ok(await updateOrgNode(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.org.manage,
  async (_req, { params, user, meta }) => {
    await deleteOrgNode(user, params.id, meta);
    return ok(null);
  },
);
