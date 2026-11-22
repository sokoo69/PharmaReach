import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { assignRolesSchema } from "@/modules/users/schema";
import { setUserRoles } from "@/modules/users/service";

export const PUT = requirePermission<{ id: string }>(
  PERMS.role.assign,
  async (req, { params, user, meta }) => {
    const { roleIds } = assignRolesSchema.parse(await readJson(req));
    return ok(await setUserRoles(user, params.id, roleIds, meta));
  },
);
