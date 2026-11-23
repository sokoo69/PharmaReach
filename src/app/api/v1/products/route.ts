import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { productInputSchema, productListQuerySchema } from "@/modules/products/schema";
import { createProduct, listProducts } from "@/modules/products/service";

export const GET = requirePermission(PERMS.product.read, async (req) => {
  const query = productListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listProducts(query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});

export const POST = requirePermission(PERMS.product.manage, async (req, { user, meta }) => {
  const input = productInputSchema.parse(await readJson(req));
  return ok(await createProduct(user, input, meta), undefined, { status: 201 });
});
