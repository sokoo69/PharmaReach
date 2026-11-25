import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DeviationView } from "@/modules/plan-deviation/components/deviation-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("planDeviation"))("title") };
}

export default async function PlanDeviationPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.tourplan.read)) return <Forbidden />;
  return <DeviationView selfId={user.id} />;
}
