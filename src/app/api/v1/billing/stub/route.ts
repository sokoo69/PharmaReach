import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { stubOutcomeSchema } from "@/modules/billing/schema";
import { stubOutcome } from "@/modules/billing/service";

/** Stub gateway only (404 otherwise): the outcome picked on /subscription/pay. */
export const POST = requirePermission(PERMS.billing.manage, async (req) => {
  const { reference, paid } = stubOutcomeSchema.parse(await readJson(req));
  await stubOutcome(reference, paid);
  return ok(null);
});
