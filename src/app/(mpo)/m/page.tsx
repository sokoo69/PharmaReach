import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { NextBestCards } from "@/modules/ai/components/next-best-cards";
import { InstallPrompt } from "@/modules/mpo/components/install-prompt";
import { OnlineOnly } from "@/modules/mpo/components/online-only";
import { SyncStatus } from "@/modules/mpo/components/sync-status";
import { TodayPlan } from "@/modules/mpo/components/today-plan";
import { OccasionsCard } from "@/modules/visit-plan/components/occasions-card";
import { VisitPlanCard } from "@/modules/visit-plan/components/visit-plan-card";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("home") };
}

export default async function MpoHomePage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("mpo")]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-slate-900">
        {t("hello", { name: user.name ?? "" })}
      </h1>
      <InstallPrompt />
      <TodayPlan limit={5} />
      <SyncStatus />
      {can(user, PERMS.doctor.read) && (
        <OnlineOnly>
          <NextBestCards />
          <VisitPlanCard />
          <OccasionsCard />
        </OnlineOnly>
      )}
    </div>
  );
}
