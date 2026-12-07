import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { incentiveRuleSchema } from "@/modules/incentives/schema";
import { getRule, saveRule } from "@/modules/incentives/service";

export const GET = requirePermission(PERMS.incentive.read, async () => ok(await getRule()));

/** Set the one incentive rule (basis, threshold %, rate %). */
export const PUT = requirePermission(PERMS.incentive.manage, async (req, { user, meta }) => {
  const input = incentiveRuleSchema.parse(await readJson(req));
  return ok(await saveRule(user, input, meta));
});
