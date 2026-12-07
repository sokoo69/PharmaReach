import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { dayQuerySchema } from "@/modules/attendance/schema";
import { dailyAttendance } from "@/modules/attendance/service";

/** Field people in scope on a day: status, first check-in, visits. */
export const GET = requirePermission(PERMS.attendance.read, async (req, { user }) => {
  const { day } = dayQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await dailyAttendance(user, day));
});
