import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { PERMS } from "@/lib/permissions";
import { exportDcrs } from "@/modules/dcr/query";
import { dcrListQuerySchema } from "@/modules/dcr/schema";

const dhakaTime = (iso: string) =>
  new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Dhaka" }).slice(0, 16);

/** CSV of the filtered visit reports (times in Dhaka). */
export const GET = requirePermission(PERMS.dcr.read, async (req, { user }) => {
  const query = dcrListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const [rows, t] = await Promise.all([exportDcrs(user, query), getTranslations("dcrList")]);
  const csv = toCsv([
    [
      t("colCheckIn"),
      t("colCheckOut"),
      t("colPerson"),
      t("colKind"),
      t("colTarget"),
      t("colTerritory"),
      t("colValid"),
      t("colPlanned"),
      t("colProducts"),
      t("colPhoto"),
      t("colFlagged"),
    ],
    ...rows.map((r) => [
      dhakaTime(r.checkInAt),
      r.checkOutAt ? dhakaTime(r.checkOutAt) : "",
      r.mpo,
      t(`kinds.${r.target.kind}`),
      r.target.name,
      r.target.territoryCode,
      r.valid ? t("yes") : t("no"),
      r.planned ? t("yes") : t("no"),
      String(r.productCount),
      r.hasPhoto ? t("yes") : t("no"),
      r.flagged ? t("yes") : t("no"),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="visit-reports.csv"',
      "Cache-Control": "no-store",
    },
  });
});
