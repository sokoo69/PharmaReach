import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getPlanningOptions } from "@/modules/tour-plans/service";

/** Doctors and pharmacies the user may plan (territory scope), plus class frequencies. */
export const GET = requirePermission(PERMS.tourplan.create, async (_req, { user }) =>
  ok(await getPlanningOptions(user)),
);
