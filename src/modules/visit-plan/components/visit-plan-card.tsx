"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Num } from "@/components/ui/num";
import { dayToDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetMyVisitPlanQuery } from "../api";

const PREVIEW = 10;
const CLASS_TONE = { A: "brand", B: "warning", C: "neutral" } as const;

/** MPO home: doctors still to visit this month. Hidden for users without a territory. */
export function VisitPlanCard() {
  const t = useTranslations("visitPlan");
  const format = useFormatter();
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const { data, error, isLoading } = useGetMyVisitPlanQuery();
  const [showAll, setShowAll] = useState(false);

  if (isLoading) return <CardShell title={t("title")}>{t("loading")}</CardShell>;
  if (error) {
    return (
      <CardShell title={t("title")}>
        <p role="alert" className="text-red-700">
          {errorMessage(error)}
        </p>
      </CardShell>
    );
  }
  if (!data?.territory) return null;

  const overdue = data.rows.filter((r) => r.status === "OVERDUE").length;
  const rows = showAll ? data.rows : data.rows.slice(0, PREVIEW);
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <CardShell
      title={t("title")}
      subtitle={t("subtitle", {
        territory: `${data.territory.code} · ${data.territory.name}`,
        month: dates.monthYear(data.month),
      })}
    >
      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label={t("overdue")} value={overdue} tone="text-red-700" />
        <Stat label={t("due")} value={data.rows.length - overdue} tone="text-amber-700" />
        <Stat label={t("completed")} value={data.completed} tone="text-brand-700" />
      </dl>
      {data.rows.length === 0 ? (
        <p className="text-slate-600">{t("allDone")}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.doctorId} className="flex min-h-14 items-center gap-3 py-2">
              <Badge tone={CLASS_TONE[r.doctorClass]}>{r.doctorClass}</Badge>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/doctors/${r.doctorId}`}
                  className="text-brand-700 block truncate font-medium hover:underline"
                >
                  {r.name}
                </Link>
                <span className="text-xs text-slate-500">
                  {r.specialty} · {t("visits", { done: r.done, required: r.required })}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Badge tone={r.status === "OVERDUE" ? "danger" : "warning"}>
                  {t(r.status === "OVERDUE" ? "overdue" : "due")}
                </Badge>
                <span className="text-xs text-slate-500">
                  {t("dueBy", { date: day(r.nextDueDate) })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.rows.length > PREVIEW && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setShowAll((s) => !s)}
        >
          {showAll ? t("showLess") : t("showAll", { count: data.rows.length })}
        </Button>
      )}
    </CardShell>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-md bg-slate-50 px-2 py-3">
      <dd className={`text-2xl font-semibold ${tone}`}>
        <Num value={value} />
      </dd>
      <dt className="text-xs text-slate-600">{label}</dt>
    </div>
  );
}

export function CardShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-slate-600">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}
