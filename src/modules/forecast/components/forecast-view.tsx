"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useDates } from "@/lib/i18n/use-dates";
import { useGetReachableUnitsQuery } from "@/modules/dashboards/api";
import { ExportMenu } from "@/modules/exports/components/export-menu";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetSalesForecastQuery } from "../api";
import { BASES, type Basis, type ForecastDto } from "../schema";
import { ForecastChart } from "./forecast-chart";

type Line = Omit<ForecastDto["rows"][number], "code" | "name" | "area"> & {
  code: string | null;
  name: string | null;
  area: string | null;
};

/** Manager report: expected sales per territory for this month and the next two. */
export function ForecastView({ canExport }: { canExport: boolean }) {
  const t = useTranslations("forecast");
  const tReports = useTranslations("reports");
  const tTypes = useTranslations("orgPage.types");
  const format = useFormatter();
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const [basis, setBasis] = useState<Basis>("SECONDARY");
  const [node, setNode] = useState("");
  const units = useGetReachableUnitsQuery();
  const { data, error, isFetching } = useGetSalesForecastQuery({ basis, node: node || undefined });

  const money = (v: string | undefined) =>
    v === undefined
      ? "—"
      : format.number(Number(v), {
          style: "currency",
          currency: "BDT",
          maximumFractionDigits: 0,
        });
  const amount = (key: string, header: string, value: (l: Line) => string | undefined) => ({
    key,
    header,
    align: "right" as const,
    className: "tabular-nums",
    cell: (l: Line) => money(value(l)),
  });
  const month = (i: 0 | 1 | 2) => (data ? dates.monthName(Number(data.months[i].slice(5))) : "");
  const columns: Column<Line>[] = [
    {
      key: "territory",
      header: t("territory"),
      cell: (l) =>
        l.code === null ? (
          tReports("total")
        ) : (
          <span>
            <span className="font-medium">{l.code}</span> · {l.name}
            {l.area && <span className="block text-xs text-slate-500">{l.area}</span>}
          </span>
        ),
    },
    amount("last", t("lastMonth"), (l) => l.lastMonth),
    amount("soFar", t("soFarThisMonth"), (l) => l.soFar),
    amount("m0", t("forecastFor", { month: month(0) }), (l) => l.next?.[0]),
    amount("m1", t("forecastFor", { month: month(1) }), (l) => l.next?.[1]),
    amount("m2", t("forecastFor", { month: month(2) }), (l) => l.next?.[2]),
    {
      key: "basis",
      header: t("howSure"),
      cell: (l) =>
        l.code === null ? null : !l.next ? (
          <span className="text-slate-500">{t("tooShort")}</span>
        ) : (
          <span>
            {l.errorPct === null ? t("errorUnknown") : t("error", { pct: l.errorPct })}
            <span className="block text-xs text-slate-500">
              {t(l.seasonal ? "seasonal" : "averageOnly")}
            </span>
          </span>
        ),
    },
  ];
  const total: Line | null = data
    ? {
        id: "total",
        code: null,
        name: null,
        area: null,
        seasonal: false,
        errorPct: null,
        ...data.total,
      }
    : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("description")}
        actions={
          <>
            {canExport && (
              <ExportMenu exportKey="sales-forecast" params={{ basis, node: node || undefined }} />
            )}
            <Link
              href="/reports"
              className="inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="size-4" aria-hidden />
              {tReports("allReports")}
            </Link>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={t("basis")}
          value={basis}
          onChange={(e) => setBasis(e.target.value as Basis)}
          options={BASES.map((b) => ({ value: b, label: t(`bases.${b}`) }))}
        />
        <Select
          label={tReports("unit")}
          value={node}
          onChange={(e) => setNode(e.target.value)}
          options={[
            { value: "", label: tReports("allUnits") },
            ...(units.data ?? []).map((u) => ({
              value: u.id,
              label: `${tTypes(u.type)} · ${u.code} · ${u.name}`,
            })),
          ]}
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : null}
      <div
        className={isFetching && data ? "flex flex-col gap-6 opacity-60" : "flex flex-col gap-6"}
      >
        {data && data.rows.length > 0 && <ForecastChart data={data} />}
        <Table
          columns={columns}
          rows={data?.rows ?? []}
          getRowKey={(l) => l.id}
          loading={isFetching && !data}
          caption={t("title")}
          emptyMessage={t("empty")}
          footer={total}
        />
      </div>
      <div className="flex flex-col gap-1 text-xs text-slate-500">
        {data && data.total.without > 0 && <p>{t("without", { count: data.total.without })}</p>}
        <p>{t("note")}</p>
      </div>
    </div>
  );
}
