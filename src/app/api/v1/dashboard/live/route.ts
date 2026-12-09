import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { nodeQuerySchema } from "@/modules/dashboards/schema";
import { liveTeam } from "@/modules/dashboards/service";

export const GET = requirePermission(PERMS.report.read, async (req, { user }) => {
  const { node } = nodeQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await liveTeam(user, node));
});
