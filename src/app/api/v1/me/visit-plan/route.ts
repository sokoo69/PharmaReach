import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getVisitPlan } from "@/modules/visit-plan/service";

/** The signed-in MPO's doctors still to visit this month (own territory today). */
export const GET = requirePermission(PERMS.doctor.read, async (_req, { user }) =>
  ok(await getVisitPlan(user.id)),
);
