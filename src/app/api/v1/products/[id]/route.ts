import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { productInputSchema } from "@/modules/products/schema";
import { deleteProduct, getProduct, updateProduct } from "@/modules/products/service";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.product.read, async (_req, { params }) =>
  ok(await getProduct(params.id)),
);

export const PATCH = requirePermission<Params>(
  PERMS.product.manage,
  async (req, { params, user, meta }) => {
    const input = productInputSchema.parse(await readJson(req));
    return ok(await updateProduct(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.product.manage,
  async (_req, { params, user, meta }) => {
    await deleteProduct(user, params.id, meta);
    return ok(null);
  },
);
