import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { roleInputSchema } from "@/modules/roles/schema";
import { deleteRole, getRole, updateRole } from "@/modules/roles/service";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.role.read, async (_req, { params }) =>
  ok(await getRole(params.id)),
);

export const PATCH = requirePermission<Params>(
  PERMS.role.manage,
  async (req, { params, user, meta }) => {
    const input = roleInputSchema.parse(await readJson(req));
    return ok(await updateRole(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.role.manage,
  async (_req, { params, user, meta }) => {
    await deleteRole(user, params.id, meta);
    return ok(null);
  },
);
