import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { leaderboardQuerySchema } from "@/modules/incentives/schema";
import { leaderboard } from "@/modules/incentives/service";

/** Ranked MPOs or areas in scope for a month and basis. */
export const GET = requirePermission(PERMS.target.read, async (req, { user }) => {
  const q = leaderboardQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await leaderboard(user, q.month, q.basis, q.level));
});
