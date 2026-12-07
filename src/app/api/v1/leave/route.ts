import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { leaveInputSchema, leaveListQuerySchema } from "@/modules/leave/schema";
import { createLeave, listLeaves } from "@/modules/leave/service";

/** Own requests; approvers also see requests of people in their scope. */
export const GET = requirePermission(PERMS.leave.read, async (req, { user }) => {
  const q = leaveListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listLeaves(user, q, can(user, PERMS.leave.approve));
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});

export const POST = requirePermission(PERMS.leave.create, async (req, { user, meta }) => {
  const input = leaveInputSchema.parse(await readJson(req));
  return ok(await createLeave(user, input, meta), undefined, { status: 201 });
});
