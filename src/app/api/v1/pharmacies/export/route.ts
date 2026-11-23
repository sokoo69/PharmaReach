import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { PERMS } from "@/lib/permissions";
import { pharmacyListQuerySchema } from "@/modules/pharmacies/schema";
import { exportPharmacies } from "@/modules/pharmacies/service";

/** CSV of every pharmacy matching the list filters, within the user's territories. */
export const GET = requirePermission(PERMS.pharmacy.read, async (req, { user }) => {
  const query = pharmacyListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const [rows, t] = await Promise.all([
    exportPharmacies(user, query),
    getTranslations("pharmaciesPage"),
  ]);
  const csv = toCsv([
    [
      t("name"),
      t("ownerName"),
      t("phone"),
      t("address"),
      t("territory"),
      t("status"),
      t("creditLimit"),
      t("dueAmount"),
      t("latitude"),
      t("longitude"),
    ],
    ...rows.map((p) => [
      p.name,
      p.ownerName ?? "",
      p.phone ?? "",
      p.address,
      p.territory.code,
      t(`statuses.${p.status}`),
      p.creditLimit,
      p.dueAmount,
      p.lat.toFixed(6),
      p.lng.toFixed(6),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="pharmacies.csv"',
      "Cache-Control": "no-store",
    },
  });
});
