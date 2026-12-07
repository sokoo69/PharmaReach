import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getOrder } from "@/modules/orders/processing";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.order.read, async (_req, { params, user }) =>
  ok(await getOrder(user, params.id)),
);
