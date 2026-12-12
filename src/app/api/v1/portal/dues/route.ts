import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { portalDuesQuerySchema } from "@/modules/portal/schema";
import { listPortalDues } from "@/modules/portal/service";

export const GET = requirePermission(PERMS.distributor.portal, async (req, { user }) => {
  const q = portalDuesQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total, totalDue } = await listPortalDues(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total, totalDue });
});
