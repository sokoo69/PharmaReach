"use client";

import { CalendarDays, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListMyPlansQuery } from "../api";
import { plannableMonths } from "../rules";
import type { TourPlanSummary } from "../schema";
import { STATUS_TONE } from "./tour-plan-editor";

/** Plannable months (with or without a plan yet) followed by older plans. */
export function MyPlans() {
  const t = useTranslations("tourPlans");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const { data = [], error, isLoading } = useListMyPlansQuery();

  const open = plannableMonths(dhakaDate(new Date()));
  const byMonth = new Map(data.map((p) => [p.month, p]));
  const older = data.filter((p) => !open.includes(p.month));
  const label = (month: string) =>
    format.dateTime(dayToDate(`${month}-01`), { month: "long", year: "numeric", timeZone: "UTC" });

  const row = (month: string, plan: TourPlanSummary | undefined) => (
    <li key={month}>
      <Link
        href={`/tour-plans/${month}`}
        className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-slate-50"
      >
        <CalendarDays className="size-5 shrink-0 text-slate-400" aria-hidden />
        <span className="flex-1 font-medium text-slate-900">{label(month)}</span>
        {plan ? (
          <>
            <span className="text-sm text-slate-500">
              {t("callCount", { count: plan.itemCount })}
            </span>
            <Badge tone={STATUS_TONE[plan.status]}>{t(`status.${plan.status}`)}</Badge>
          </>
        ) : (
          <span className="text-sm text-slate-500">{t("notStarted")}</span>
        )}
        <ChevronRight className="size-4 text-slate-400" aria-hidden />
      </Link>
    </li>
  );

  if (error) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-slate-900">{t("myPlans")}</h2>
      <ul
        className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white"
        aria-busy={isLoading || undefined}
      >
        {open.map((m) => row(m, byMonth.get(m)))}
        {older.map((p) => row(p.month, p))}
      </ul>
    </section>
  );
}
