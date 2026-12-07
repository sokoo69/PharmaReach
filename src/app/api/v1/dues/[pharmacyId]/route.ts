import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getStatement } from "@/modules/dues/service";

type Params = { pharmacyId: string };

/** A pharmacy's statement: deliveries, payments, return credits, with running due. */
export const GET = requirePermission<Params>(PERMS.payment.read, async (_req, { params, user }) =>
  ok(await getStatement(user, params.pharmacyId)),
);
