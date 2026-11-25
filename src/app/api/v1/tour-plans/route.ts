import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listMyPlans } from "@/modules/tour-plans/service";

/** The signed-in user's own plans, newest month first. */
export const GET = requirePermission(PERMS.tourplan.create, async (_req, { user }) =>
  ok(await listMyPlans(user)),
);
