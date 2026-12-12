import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { FlaggedVisitsView } from "@/modules/visit-risk/components/flagged-visits-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("visitRisk"))("title") };
}

/** Managers: visits with fake-visit signals to decide on. */
export default async function FlaggedVisitsPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.dcr.review)) return <Forbidden />;
  return <FlaggedVisitsView />;
}
