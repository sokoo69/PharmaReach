import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { monthQuerySchema } from "@/modules/incentives/schema";
import { achievementMonth } from "@/modules/incentives/service";

/** Live achievement % per MPO in scope (primary + secondary) with the incentive estimate. */
export const GET = requirePermission(PERMS.target.read, async (req, { user }) => {
  const { month } = monthQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await achievementMonth(user, month));
});
