import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { deliverSchema } from "@/modules/orders/schema";
import { confirmDelivery } from "@/modules/portal/service";

export const POST = requirePermission<{ id: string }>(
  PERMS.distributor.portal,
  async (req, { params, user, meta }) =>
    ok(await confirmDelivery(user, params.id, deliverSchema.parse(await readJson(req)), meta)),
);
