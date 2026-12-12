import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { promotionSchema } from "@/modules/products/schema";
import { setPromotion } from "@/modules/products/service";

/** Focus flag and literature link only; price, code and name stay as they are. */
export const PATCH = requirePermission<{ id: string }>(
  PERMS.product.manage,
  async (req, { params, user, meta }) =>
    ok(await setPromotion(user, params.id, promotionSchema.parse(await readJson(req)), meta)),
);
