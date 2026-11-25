import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listDcrs } from "@/modules/dcr/query";
import { dcrListQuerySchema } from "@/modules/dcr/schema";

/** Visit reports the viewer may see, filtered (date range defaults to today, Dhaka). */
export const GET = requirePermission(PERMS.dcr.read, async (req, { user }) => {
  const query = dcrListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listDcrs(user, query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});
