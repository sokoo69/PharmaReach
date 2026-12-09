import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { freezeSchema } from "@/modules/incentives/schema";
import { freezeMonth } from "@/modules/incentives/periods";

/** Freeze a past, calculated month with no open disputes. */
export const POST = requirePermission(PERMS.incentive.manage, async (req, { user, meta }) => {
  const { month } = freezeSchema.parse(await readJson(req));
  return ok(await freezeMonth(user, month, meta));
});
