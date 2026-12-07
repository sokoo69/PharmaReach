import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { previewDispatch } from "@/modules/orders/processing";

type Params = { id: string };

/** The batches dispatch would take now (nothing is reserved). */
export const GET = requirePermission<Params>(PERMS.order.dispatch, async (_req, { params, user }) =>
  ok(await previewDispatch(user, params.id)),
);
