import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { reopenSchema } from "@/modules/incentives/schema";
import { reopenMonth } from "@/modules/incentives/periods";

/** National Sales Manager: reopen a frozen month, with a reason. */
export const POST = requirePermission(PERMS.incentive.approve, async (req, { user, meta }) => {
  const { month, reason } = reopenSchema.parse(await readJson(req));
  return ok(await reopenMonth(user, month, reason, meta));
});
