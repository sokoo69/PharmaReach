import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { deliverSchema } from "@/modules/orders/schema";
import { deliverOrder } from "@/modules/orders/processing";

type Params = { id: string };

/** DISPATCHED → DELIVERED: the order total is added to the pharmacy's due. */
export const POST = requirePermission<Params>(
  PERMS.order.deliver,
  async (req, { params, user, meta }) => {
    const input = deliverSchema.parse(await readJson(req));
    return ok(await deliverOrder(user, params.id, input, meta));
  },
);
