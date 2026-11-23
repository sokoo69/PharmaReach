import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { OccasionsCard } from "@/modules/visit-plan/components/occasions-card";
import { VisitPlanCard } from "@/modules/visit-plan/components/visit-plan-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

/** Home. Field users see their visit plan (if assigned a territory) and doctor occasions. */
export default async function DashboardPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("dashboard")]);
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
