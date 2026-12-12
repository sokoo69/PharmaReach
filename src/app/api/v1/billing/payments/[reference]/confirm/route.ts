import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { settlePayment } from "@/modules/billing/service";

/** After returning from the gateway: ask it for the outcome and apply it (idempotent). */
export const POST = requirePermission<{ reference: string }>(
  PERMS.billing.manage,
  async (_req, { params, user, meta }) => ok(await settlePayment(user, params.reference, meta)),
);
