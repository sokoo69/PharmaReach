import { getTranslations } from "next-intl/server";
import { ok, requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { monthQuerySchema } from "@/modules/attendance/schema";
import { monthlyAttendance } from "@/modules/attendance/service";

/** Month grid and totals per person in scope. ?format=csv downloads the totals (report:export). */
export const GET = requirePermission(PERMS.attendance.read, async (req, { user }) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const { month, userId } = monthQuerySchema.parse(params);
  const data = await monthlyAttendance(user, month, userId);
  if (params.format !== "csv") return ok(data);
  if (!can(user, PERMS.report.export)) throw new AppError("FORBIDDEN", "Export not allowed");
  const t = await getTranslations("attendance");
  const csv = toCsv([
    [
      t("person"),
      t("territory"),
      t("status.PRESENT"),
      t("status.LATE"),
      t("status.ON_LEAVE"),
      t("status.ABSENT"),
      t("status.WEEKLY_OFF"),
      t("workdays"),
    ],
    ...data.rows.map((r) => [
      r.name,
      r.territory?.code ?? "",
      String(r.counts.PRESENT),
      String(r.counts.LATE),
      String(r.counts.ON_LEAVE),
      String(r.counts.ABSENT),
      String(r.counts.WEEKLY_OFF),
      String(r.counts.workdays),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendance-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
