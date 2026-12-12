import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { portalOrdersQuerySchema } from "@/modules/portal/schema";
import { listPortalOrders } from "@/modules/portal/service";

/** Orders handed to the signed-in user's distributor. */
export const GET = requirePermission(PERMS.distributor.portal, async (req, { user }) => {
  const q = portalOrdersQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listPortalOrders(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});
