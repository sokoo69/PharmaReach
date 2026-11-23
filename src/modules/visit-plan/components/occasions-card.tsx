"use client";

import { Cake, Heart } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetMyOccasionsQuery } from "../api";
import { CardShell } from "./visit-plan-card";

/** Doctor birthdays and marriage anniversaries in the next 7 days. */
export function OccasionsCard() {
  const t = useTranslations("visitPlan");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const { data = [], error, isLoading } = useGetMyOccasionsQuery();
  const today = dhakaDate(new Date());

  const when = (d: string) =>
    d === today
      ? t("today")
      : d === addDays(today, 1)
        ? t("tomorrow")
        : format.dateTime(dayToDate(d), {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          });

  return (
    <CardShell title={t("occasionsTitle")} subtitle={t("occasionsSubtitle")}>
      {isLoading ? (
        <p className="text-slate-500">{t("loading")}</p>
      ) : error ? (
        <p role="alert" className="text-red-700">
          {errorMessage(error)}
        </p>
      ) : data.length === 0 ? (
        <p className="text-slate-600">{t("noOccasions")}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.map((o) => {
            const Icon = o.kind === "BIRTHDAY" ? Cake : Heart;
            return (
              <li key={`${o.doctorId}-${o.kind}`} className="flex min-h-14 items-center gap-3 py-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700">
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/doctors/${o.doctorId}`}
                    className="text-brand-700 block truncate font-medium hover:underline"
                  >
                    {o.name}
                  </Link>
                  <span className="text-xs text-slate-500">
                    {o.kind === "BIRTHDAY"
                      ? o.years
                        ? t("birthdayYears", { years: o.years })
                        : t("birthday")
                      : o.years
                        ? t("anniversaryYears", { years: o.years })
                        : t("anniversary")}
                    {" · "}
                    {o.territoryCode}
                  </span>
                </div>
                <span
                  className={
                    o.date === today
                      ? "text-brand-700 shrink-0 font-semibold"
                      : "shrink-0 text-slate-600"
                  }
                >
                  {when(o.date)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </CardShell>
  );
}
