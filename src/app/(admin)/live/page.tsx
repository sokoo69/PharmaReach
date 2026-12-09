import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { LiveDashboard } from "@/modules/dashboards/components/live-dashboard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dashboards"))("liveTitle") };
}

/** Area Manager live dashboard (report:read); ?node= narrows to a unit in the viewer's reach. */
export default async function LivePage({ searchParams }: PageProps<"/live">) {
  const [{ user }, query] = await Promise.all([requireSession(), searchParams]);
  if (!can(user, PERMS.report.read)) return <Forbidden />;
  const node = typeof query.node === "string" ? query.node : undefined;
  return <LiveDashboard key={node ?? "scope"} node={node} />;
}
