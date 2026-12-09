import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { monthQuerySchema } from "@/modules/incentives/schema";
import { getPeriod } from "@/modules/incentives/periods";

/** Month status (open / frozen), calculation trail and open dispute count. */
export const GET = requirePermission(PERMS.incentive.manage, async (req) => {
  const { month } = monthQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await getPeriod(month));
});
