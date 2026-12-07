import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { targetCreateSchema, targetListQuerySchema } from "@/modules/targets/schema";
import { createTarget, listTargets } from "@/modules/targets/service";

/** Targets in scope for a year and type, with achievement for ?month (or the year). */
export const GET = requirePermission(PERMS.target.read, async (req, { user }) => {
  const q = targetListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listTargets(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});

export const POST = requirePermission(PERMS.target.manage, async (req, { user, meta }) => {
  const input = targetCreateSchema.parse(await readJson(req));
  return ok(await createTarget(user, input, meta), undefined, { status: 201 });
});
