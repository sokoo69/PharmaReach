import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ForecastView } from "@/modules/forecast/components/forecast-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("forecast"))("title") };
}

/** Territory sales forecast (report:read), limited to the viewer's territory scope. */
export default async function ForecastPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.report.read)) return <Forbidden />;
  return <ForecastView canExport={can(user, PERMS.report.export)} />;
}
