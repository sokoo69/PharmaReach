import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { dispatchSchema } from "@/modules/orders/schema";
import { dispatchOrder } from "@/modules/orders/processing";

type Params = { id: string };

/** CONFIRMED → DISPATCHED: stock allocated earliest expiry first and deducted in one transaction. */
export const POST = requirePermission<Params>(
  PERMS.order.dispatch,
  async (req, { params, user, meta }) => {
    const input = dispatchSchema.parse(await readJson(req));
    return ok(await dispatchOrder(user, params.id, input, meta));
  },
);
