"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { addDays, dhakaDate } from "@/lib/dates";
import { useGetReachableUnitsQuery } from "@/modules/dashboards/api";
import { useApiErrorMessage } from "@/store/use-api-error";
import { ExportMenu } from "@/modules/exports/components/export-menu";
import { useGetReportQuery } from "../api";
import { MAX_RANGE_DAYS, type ReportColumn, type ReportKey, type ReportRow } from "../schema";

const PRESETS = ["thisMonth", "lastMonth", "last30", "thisYear"] as const;
type Preset = (typeof PRESETS)[number];

function presetRange(p: Preset, today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  switch (p) {
    case "thisMonth":
      return { from: `${month}-01`, to: today };
    case "lastMonth": {
      const end = addDays(`${month}-01`, -1);
      return { from: `${end.slice(0, 7)}-01`, to: end };
    }
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "thisYear":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

const spanDays = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;

/** Formats a report cell by column type. */
export function useCellFormat() {
  const format = useFormatter();
  return (col: ReportColumn, v: ReportRow[keyof ReportRow] | undefined): ReactNode => {
    if (v === null || v === undefined || v === "") return col.type === "text" ? "" : "—";
    switch (col.type) {
      case "money":
        return format.number(Number(v), { style: "currency", currency: "BDT" });
      case "pct":
        return `${format.number(Number(v), { maximumFractionDigits: 2 })}%`;
      case "int":
      case "decimal":
        return format.number(Number(v), { maximumFractionDigits: 1 });
      default:
        return typeof v === "number" ? format.number(v) : v;
    }
  };
}

/**
 * Shared report screen: date range (presets or custom, up to a year), optional unit, and a table
 * built from the report's column definitions with a totals row. export of the same view.
 */
export function ReportView({ reportKey, canExport }: { reportKey: ReportKey; canExport: boolean }) {
  const t = useTranslations("reports");
  const tTypes = useTranslations("orgPage.types");
  const generic = useApiErrorMessage();
  const cell = useCellFormat();
  const today = dhakaDate(new Date());
  const [range, setRange] = useState(() => presetRange("thisMonth", today));
  const [node, setNode] = useState("");
  const units = useGetReachableUnitsQuery();
  const invalid =
    !range.from ||
    !range.to ||
    range.from > range.to ||
    spanDays(range.from, range.to) > MAX_RANGE_DAYS;
  const args = { key: reportKey, ...range, node: node || undefined };
  const { data, isFetching, error } = useGetReportQuery(args, { skip: invalid });

  const columns: Column<ReportRow>[] = (data?.columns ?? []).map((c) => ({
    key: c.key,
    header: t(`columns.${c.key}`),
    align: c.type === "text" ? "left" : "right",
    className: c.type === "text" ? undefined : "tabular-nums",
    cell: (r) => cell(c, r[c.key]),
  }));
  if (columns[0]) {
    const first = columns[0];
    columns[0] = { ...first, cell: (r) => (r.id === "total" ? t("total") : first.cell(r)) };
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t(`list.${reportKey}.title`)}
        subtitle={t(`list.${reportKey}.description`)}
        actions={
          <>
            {canExport && (
              <ExportMenu
                exportKey={`report.${reportKey}`}
                params={{ ...range, node: node || undefined }}
                disabled={invalid}
              />
            )}
            <Link
              href="/reports"
              className="inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="size-4" aria-hidden />
              {t("allReports")}
            </Link>
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("presets")}>
          {PRESETS.map((p) => {
            const r = presetRange(p, today);
            const on = r.from === range.from && r.to === range.to;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => setRange(r)}
                className={
                  on
                    ? "bg-brand-600 h-10 rounded-md px-3 text-sm font-medium text-white"
                    : "h-10 rounded-md bg-slate-100 px-3 text-sm text-slate-700"
                }
              >
                {t(`preset.${p}`)}
              </button>
            );
          })}
        </div>
        <Input
          type="date"
          label={t("from")}
          value={range.from}
          max={range.to || today}
          onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
        />
        <Input
          type="date"
          label={t("to")}
          value={range.to}
          min={range.from}
          max={today}
          onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
          error={invalid ? t("rangeError", { max: MAX_RANGE_DAYS }) : undefined}
        />
        <Select
          label={t("unit")}
          value={node}
          onChange={(e) => setNode(e.target.value)}
          options={[
            { value: "", label: t("allUnits") },
            ...(units.data ?? []).map((u) => ({
              value: u.id,
              label: `${tTypes(u.type)} · ${u.code} · ${u.name}`,
            })),
          ]}
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {generic(error)}
        </p>
      ) : null}
      <Table
        columns={columns}
        rows={data?.rows ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t(`list.${reportKey}.title`)}
        emptyMessage={t("empty")}
        footer={data?.totals}
      />
      <p className="text-xs text-slate-500">{t(`list.${reportKey}.note`)}</p>
    </div>
  );
}
