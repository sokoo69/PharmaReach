import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DrilldownView } from "@/modules/dashboards/components/drilldown-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dashboards"))("overviewTitle") };
}

/** National Sales Manager drill-down Zone > Region > Area (report:read; managers see their unit). */
export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const [{ user }, query] = await Promise.all([requireSession(), searchParams]);
  if (!can(user, PERMS.report.read)) return <Forbidden />;
  const node = typeof query.node === "string" ? query.node : undefined;
  return <DrilldownView node={node} />;
}
