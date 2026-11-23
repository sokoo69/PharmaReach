import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { PERMS } from "@/lib/permissions";
import { doctorListQuerySchema } from "@/modules/doctors/schema";
import { exportDoctors } from "@/modules/doctors/service";

/** CSV of every doctor matching the list filters, within the user's territories. */
export const GET = requirePermission(PERMS.doctor.read, async (req, { user }) => {
  const query = doctorListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const [doctors, t] = await Promise.all([
    exportDoctors(user, query),
    getTranslations("doctorsPage"),
  ]);
  const csv = toCsv([
    [
      t("name"),
      t("specialty"),
      t("degree"),
      t("class"),
      t("territory"),
      t("birthday"),
      t("anniversary"),
      t("chambers"),
    ],
    ...doctors.map((d) => [
      d.name,
      d.specialty,
      d.degree,
      d.doctorClass,
      d.territory.code,
      d.birthday ?? "",
      d.anniversary ?? "",
      d.chambers.map((c) => `${c.name} (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)})`).join("; "),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="doctors.csv"',
      "Cache-Control": "no-store",
    },
  });
});
