import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { salesListQuerySchema } from "@/modules/targets/schema";
import { listPrimarySales } from "@/modules/targets/service";

/** Imported primary-sale lines in scope; meta.totalValue = sum over the filter. */
export const GET = requirePermission(PERMS.sales.read, async (req, { user }) => {
  const q = salesListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total, totalValue } = await listPrimarySales(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total, totalValue });
});
