import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { paymentInputSchema } from "@/modules/dues/schema";
import { recordPayment } from "@/modules/dues/service";

/** Money received from a pharmacy; lowers its due. */
export const POST = requirePermission(PERMS.payment.create, async (req, { user, meta }) => {
  const input = paymentInputSchema.parse(await readJson(req));
  return ok(await recordPayment(user, input, meta), undefined, { status: 201 });
});
