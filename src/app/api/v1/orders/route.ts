import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { orderInputSchema, orderListQuerySchema } from "@/modules/orders/schema";
import { createOrder, listOrders } from "@/modules/orders/service";

/** Orders in scope (MPO: own territory; Depot Manager: own depot), newest first. */
export const GET = requirePermission(PERMS.order.read, async (req, { user }) => {
  const q = orderListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listOrders(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});

/** Online order taking (the MPO app sends orders through the sync queue instead). */
export const POST = requirePermission(PERMS.order.create, async (req, { user, meta }) => {
  const input = orderInputSchema.parse(await readJson(req));
  return ok(await createOrder(user, input, meta), undefined, { status: 201 });
});
