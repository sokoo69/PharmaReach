import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { detailQuerySchema } from "@/modules/incentives/schema";
import { mpoDetail } from "@/modules/incentives/service";

/** One MPO's breakdown: own (default) or someone in scope. */
export const GET = requirePermission(PERMS.incentive.read, async (req, { user }) => {
  const q = detailQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await mpoDetail(user, q.month, q.mpoId));
});
