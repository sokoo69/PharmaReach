import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { rejectSchema } from "@/modules/orders/schema";
import { rejectOrder } from "@/modules/orders/processing";

type Params = { id: string };

/** PENDING / CREDIT_HOLD / CONFIRMED → REJECTED, with a reason. */
export const POST = requirePermission<Params>(
  PERMS.order.approve,
  async (req, { params, user, meta }) => {
    const input = rejectSchema.parse(await readJson(req));
    return ok(await rejectOrder(user, params.id, input, meta));
  },
);
