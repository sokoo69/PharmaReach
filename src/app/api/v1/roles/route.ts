import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { roleInputSchema } from "@/modules/roles/schema";
import { createRole, listRoles } from "@/modules/roles/service";

export const GET = requirePermission(PERMS.role.read, async () => ok(await listRoles()));

export const POST = requirePermission(PERMS.role.manage, async (req, { user, meta }) => {
  const input = roleInputSchema.parse(await readJson(req));
  return ok(await createRole(user, input, meta), undefined, { status: 201 });
});
