import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { reachableUnits } from "@/modules/dashboards/service";

export const GET = requirePermission(PERMS.report.read, async (_req, { user }) =>
  ok(await reachableUnits(user)),
);
