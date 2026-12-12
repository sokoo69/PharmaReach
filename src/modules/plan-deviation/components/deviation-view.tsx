"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Num } from "@/components/ui/num";
import { Select } from "@/components/ui/select";
import { dhakaDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { addMonths } from "@/modules/tour-plans/rules";
import { useGetDeviationQuery, useListFieldPeopleQuery } from "../api";
import type { DeviationReport } from "../schema";
import { DeviationCalendar } from "./deviation-calendar";
import { DeviationDay } from "./deviation-day";

/** Planned vs actual for one field person and month. Managers can switch between their people. */
export function DeviationView({ selfId }: { selfId: string }) {
  const t = useTranslations("planDeviation");
  const tCommon = useTranslations("common");
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [personId, setPersonId] = useState<string | null>(null);
  const { data: people = [] } = useListFieldPeopleQuery();
  const userId = personId ?? people[0]?.id ?? selfId;
  const { data, error, isFetching } = useGetDeviationQuery({ userId, month });

  const monthLabel = dates.monthYear(month);

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/tour-plans"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="flex flex-wrap items-end gap-3">
        {people.length > 1 && (
          <div className="w-full sm:w-72">
            <Select
              label={t("person")}
              value={userId}
              onChange={(e) => setPersonId(e.target.value)}
              options={people.map((p) => ({
                value: p.id,
                label: `${p.name} · ${p.territoryCode}`,
              }))}
            />
          </div>
        )}
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMonth(addMonths(month, -1))}
            aria-label={t("previousMonth")}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Button>
          <span className="min-w-36 text-center font-medium text-slate-900" aria-live="polite">
            {monthLabel}
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMonth(addMonths(month, 1))}
            aria-label={t("nextMonth")}
          >
            <ChevronRight className="size-5" aria-hidden />
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : (
        <Report
          key={`${data.mpo.id}-${data.month}`}
          report={data}
          today={today}
          busy={isFetching}
        />
      )}
    </div>
  );
}

function Report({
  report,
  today,
  busy,
}: {
  report: DeviationReport;
  today: string;
  busy: boolean;
}) {
  const t = useTranslations("planDeviation");
  const tPlans = useTranslations("tourPlans");
  const format = useFormatter();
  const [day, setDay] = useState(today.startsWith(report.month) ? today : `${report.month}-01`);
  const selected = report.days.find((d) => d.date === day) ?? report.days[0];
  const s = report.totals;
  const stats = [
    {
      label: t("adherence"),
      value: s.adherencePct === null ? "—" : `${format.number(s.adherencePct)}%`,
      tone: "text-slate-900",
    },
    { label: t("visited"), value: s.visited, tone: "text-brand-700" },
    { label: t("missed"), value: s.missed, tone: "text-red-700" },
    { label: t("otherDay"), value: s.otherDay, tone: "text-amber-700" },
    { label: t("unplannedCount"), value: s.unplanned, tone: "text-amber-700" },
    { label: t("pending"), value: s.pending, tone: "text-slate-600" },
  ];

  return (
    <div className="flex flex-col gap-4" aria-busy={busy || undefined}>
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <span className="font-medium">{report.mpo.name}</span>
        {report.plan ? (
          <Badge tone={report.plan.status === "APPROVED" ? "brand" : "warning"}>
            {tPlans(`status.${report.plan.status}`)}
          </Badge>
        ) : (
          <Badge tone="danger">{t("noPlan")}</Badge>
        )}
        {report.plan && report.plan.status !== "APPROVED" && (
          <span className="text-amber-700">{t("notApprovedNote")}</span>
        )}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
        {stats.map((x) => (
          <div key={x.label} className="rounded-md border border-slate-200 bg-white px-2 py-3">
            <dd className={`text-xl font-semibold ${x.tone}`}>
              {typeof x.value === "number" ? <Num value={x.value} /> : x.value}
            </dd>
            <dt className="text-xs text-slate-600">{x.label}</dt>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <DeviationCalendar
          month={report.month}
          days={report.days}
          selected={selected.date}
          today={today}
          onSelect={setDay}
        />
        <DeviationDay day={selected} names={report} />
      </div>
    </div>
  );
}
