import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { approveSchema } from "@/modules/orders/schema";
import { approveOrder } from "@/modules/orders/processing";

type Params = { id: string };

/** PENDING / CREDIT_HOLD → CONFIRMED (credit re-checked; override needs pharmacy:credit). */
export const POST = requirePermission<Params>(
  PERMS.order.approve,
  async (req, { params, user, meta }) => {
    const input = approveSchema.parse(await readJson(req));
    return ok(await approveOrder(user, params.id, input, meta));
  },
);
