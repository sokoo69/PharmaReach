import { BarChart3, CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { TodayPlan } from "@/modules/mpo/components/today-plan";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("plan") };
}

export default async function MpoPlanPage() {
  const t = await getTranslations("mpo");
  return (
    <div className="flex flex-col gap-4">
      <TodayPlan />
      <div className="grid grid-cols-2 gap-2">
        <Link href="/tour-plans" className={buttonClasses({ variant: "secondary", size: "lg" })}>
          <CalendarDays className="size-4" aria-hidden />
          {t("monthlyPlan")}
        </Link>
        <Link
          href="/tour-plans/deviation"
          className={buttonClasses({ variant: "secondary", size: "lg" })}
        >
          <BarChart3 className="size-4" aria-hidden />
          {t("plannedVsActual")}
        </Link>
      </div>
    </div>
  );
}
