import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can, isPortalOnly } from "@/lib/rbac";
import { runWithTenant } from "@/lib/tenant-context";
import { getTerritoryAt } from "@/modules/assignments/service";
import { OccasionsCard } from "@/modules/visit-plan/components/occasions-card";
import { VisitPlanCard } from "@/modules/visit-plan/components/visit-plan-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

/**
 * Home. Field people (holding a territory today) go to the MPO app (/m) unless they asked for the
 * web view (?web=1, linked from the app's More tab).
 */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const [{ user }, t, query] = await Promise.all([
    requireSession(),
    getTranslations("dashboard"),
    searchParams,
  ]);
  if (isPortalOnly(user)) redirect("/portal");
  if (user.tenantId && query.web !== "1") {
    const territory = await runWithTenant(user.tenantId, () => getTerritoryAt(user.id, new Date()));
    if (territory) redirect("/m");
  }
  const fieldCards = can(user, PERMS.doctor.read);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{t("title")}</h1>
        <p className="mt-1 text-sm text-slate-600">{t("subtitle")}</p>
      </div>
      {fieldCards ? (
        <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
          <VisitPlanCard />
          <OccasionsCard />
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {t("empty")}
        </div>
      )}
    </div>
  );
}
