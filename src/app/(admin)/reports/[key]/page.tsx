import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ReportView } from "@/modules/reports/components/report-view";
import { isReportKey } from "@/modules/reports/schema";

export async function generateMetadata({ params }: PageProps<"/reports/[key]">): Promise<Metadata> {
  const { key } = await params;
  const t = await getTranslations("reports");
  return { title: isReportKey(key) ? t(`list.${key}.title`) : t("title") };
}

/** One report (report:read), limited to the viewer's territory scope. */
export default async function ReportPage({ params }: PageProps<"/reports/[key]">) {
  const [{ user }, { key }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.report.read)) return <Forbidden />;
  if (!isReportKey(key)) notFound();
  return <ReportView reportKey={key} canExport={can(user, PERMS.report.export)} />;
}
