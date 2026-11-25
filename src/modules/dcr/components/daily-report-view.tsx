"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Printer } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListFieldPeopleQuery } from "@/modules/plan-deviation/api";
import { useGetDailyReportQuery } from "../api";
import { CallCard } from "./call-card";

/** One person's compiled day: totals, then every call in order. Printable. */
export function DailyReportView({ selfId }: { selfId: string }) {
  const t = useTranslations("dcrDaily");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const [date, setDate] = useState(today);
  const [personId, setPersonId] = useState<string | null>(null);
  const { data: people = [] } = useListFieldPeopleQuery();
  const userId = personId ?? people[0]?.id ?? selfId;
  const { data, error, isFetching } = useGetDailyReportQuery({ userId, date });
  const time = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), { timeStyle: "short" }) : "—";
  const s = data?.summary;

  const stats = s && [
    {
      label: t("calls"),
      value: `${s.calls}`,
      sub: t("split", { doctors: s.doctorCalls, pharmacies: s.pharmacyCalls }),
    },
    {
      label: t("valid"),
      value: `${s.valid}/${s.calls}`,
      sub: s.invalid ? t("invalidCount", { count: s.invalid }) : "",
    },
    {
      label: t("planned"),
      value: `${s.planned}/${s.plannedForDay}`,
      sub: s.unplanned ? t("unplannedCount", { count: s.unplanned }) : "",
    },
    { label: t("productsDetailed"), value: `${s.productsDetailed}`, sub: "" },
    {
      label: t("fieldTime"),
      value: `${time(s.firstCheckIn)}–${time(s.lastCheckOut)}`,
      sub: t("inVisits", { count: s.visitMinutes }),
    },
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Link
        href="/dcr"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline print:hidden"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader
        title={t("title")}
        subtitle={
          data
            ? `${data.mpo.name} · ${format.dateTime(dayToDate(date), { dateStyle: "full", timeZone: "UTC" })}`
            : t("subtitle")
        }
        actions={
          <Button variant="secondary" onClick={() => window.print()} className="print:hidden">
            <Printer className="size-4" aria-hidden />
            {t("print")}
          </Button>
        }
      />
      <div className="flex flex-wrap items-end gap-3 print:hidden">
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
            onClick={() => setDate(addDays(date, -1))}
            aria-label={t("previousDay")}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Button>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label={t("date")}
            className="h-10 rounded-md border border-slate-300 px-3 text-sm"
          />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDate(addDays(date, 1))}
            disabled={date >= today}
            aria-label={t("nextDay")}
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
        <div className="flex flex-col gap-4" aria-busy={isFetching || undefined}>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {stats!.map((x) => (
              <div key={x.label} className="rounded-md border border-slate-200 bg-white px-3 py-2">
                <dt className="text-xs text-slate-600">{x.label}</dt>
                <dd className="text-lg font-semibold text-slate-900">{x.value}</dd>
                {x.sub && <dd className="text-xs text-slate-500">{x.sub}</dd>}
              </div>
            ))}
          </dl>
          {data.calls.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
              {t("noCalls")}
            </p>
          ) : (
            data.calls.map((c) => <CallCard key={c.id} call={c} linkToDetail />)
          )}
        </div>
      )}
    </div>
  );
}
