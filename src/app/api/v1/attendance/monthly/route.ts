import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { monthQuerySchema } from "@/modules/attendance/schema";
import { monthlyAttendance } from "@/modules/attendance/service";

/** Month grid and totals per person in scope. Export: /api/v1/exports/attendance-monthly. */
export const GET = requirePermission(PERMS.attendance.read, async (req, { user }) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const { month, userId } = monthQuerySchema.parse(params);
  const data = await monthlyAttendance(user, month, userId);
  return ok(data);
});
