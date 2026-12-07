import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { calculateSchema } from "@/modules/incentives/schema";
import { calculateIncentives } from "@/modules/incentives/service";

/** Calculate and store the month's incentives for everyone in scope (recalculation allowed). */
export const POST = requirePermission(PERMS.incentive.manage, async (req, { user, meta }) => {
  const { month } = calculateSchema.parse(await readJson(req));
  return ok(await calculateIncentives(user, month, meta));
});
