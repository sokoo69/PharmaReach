import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { checkoutSchema } from "@/modules/billing/schema";
import { startCheckout } from "@/modules/billing/service";

/** Start paying a month of a plan; the client goes to the returned redirectUrl. */
export const POST = requirePermission(PERMS.billing.manage, async (req, { user, meta }) =>
  ok(await startCheckout(user, checkoutSchema.parse(await readJson(req)), meta), undefined, {
    status: 201,
  }),
);
