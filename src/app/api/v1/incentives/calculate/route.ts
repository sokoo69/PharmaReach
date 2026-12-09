import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { calculateSchema } from "@/modules/incentives/schema";
import { calculateIncentives } from "@/modules/incentives/service";

/** Calculate the month for everyone in scope; recalculation needs a reason; frozen months refused. */
export const POST = requirePermission(PERMS.incentive.manage, async (req, { user, meta }) => {
  const { month, reason } = calculateSchema.parse(await readJson(req));
  return ok(await calculateIncentives(user, month, reason, meta));
});
