import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getTodayVisits } from "@/modules/dcr/service";

/** The signed-in MPO's visits today and the open one. */
export const GET = requirePermission(PERMS.dcr.create, async (_req, { user }) =>
  ok(await getTodayVisits(user)),
);
