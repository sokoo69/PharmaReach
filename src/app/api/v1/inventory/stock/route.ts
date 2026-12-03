import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { stockListQuerySchema } from "@/modules/inventory/schema";
import { listStock } from "@/modules/inventory/service";

/** Stock lines of the depots in scope, with filters; meta.units = total units of the filter. */
export const GET = requirePermission(PERMS.inventory.read, async (req, { user }) => {
  const query = stockListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total, units } = await listStock(user, query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total, units });
});
