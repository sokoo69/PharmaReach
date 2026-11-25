import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DailyReportView } from "@/modules/dcr/components/daily-report-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dcrDaily"))("title") };
}

export default async function DailyReportPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.dcr.read)) return <Forbidden />;
  return <DailyReportView selfId={user.id} />;
}
