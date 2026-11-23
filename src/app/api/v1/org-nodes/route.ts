import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode, listOrgNodes } from "@/modules/org/service";

export const GET = requirePermission(PERMS.org.read, async () => ok(await listOrgNodes()));

export const POST = requirePermission(PERMS.org.manage, async (req, { user, meta }) => {
  const input = orgNodeCreateSchema.parse(await readJson(req));
  return ok(await createOrgNode(user, input, meta), undefined, { status: 201 });
});
