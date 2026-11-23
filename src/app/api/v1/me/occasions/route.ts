import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getUpcomingOccasions } from "@/modules/visit-plan/service";

/** Doctor birthdays and anniversaries in the next 7 days, within the user's territories. */
export const GET = requirePermission(PERMS.doctor.read, async (_req, { user }) =>
  ok(await getUpcomingOccasions(user)),
);
