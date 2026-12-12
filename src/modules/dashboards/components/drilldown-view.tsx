"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Num } from "@/components/ui/num";
import { PageHeader } from "@/components/layout/page-header";
import { Table, type Column } from "@/components/ui/table";
import { useGetDrilldownQuery } from "../api";
import type { DrillRow } from "../schema";
import { KpiCards } from "./kpi-cards";
import { PlanBar } from "./live-dashboard";

/** National Sales Manager view: Zone › Region › Area (› territory), today and month to date. */
export function DrilldownView({ node }: { node?: string }) {
  const t = useTranslations("dashboards");
  const tTypes = useTranslations("orgPage.types");
  const format = useFormatter();
  const router = useRouter();
  const { data, isLoading, isError } = useGetDrilldownQuery(node, { pollingInterval: 120_000 });
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const pct = (v: number | null) => (v === null ? "—" : `${format.number(v)}%`);
  const open = (r: DrillRow) => r.canDrill && router.push(`/overview?node=${r.id}`);

  const columns: Column<DrillRow>[] = [
    {
      key: "name",
      header: t("unit"),
      cell: (r) => (
        <span className="inline-flex items-center gap-1">
          <span className="text-xs text-slate-500">{tTypes(r.type)}</span>
          <span className="font-medium text-slate-900">{r.name}</span>
          <span className="text-slate-500">{r.code}</span>
          {r.canDrill && <ChevronRight className="size-4 text-slate-400" aria-hidden />}
        </span>
      ),
    },
    {
      key: "active",
      header: t("kpi.active"),
      align: "right",
      cell: (r) => (
        <>
          <Num value={r.kpis.active} />/<Num value={r.kpis.people} />
        </>
      ),
    },
    {
      key: "plan",
      header: t("callsVsPlan"),
      cell: (r) => <PlanBar done={r.kpis.plannedDone} planned={r.kpis.planned} />,
    },
    {
      key: "calls",
      header: t("callsToday"),
      align: "right",
      cell: (r) => <Num value={r.kpis.calls} />,
    },
    { key: "valid", header: t("kpi.valid"), align: "right", cell: (r) => pct(r.kpis.validPct) },
    {
      key: "mtdCalls",
      header: t("mtdCalls"),
      align: "right",
      cell: (r) => <Num value={r.mtdCalls} />,
    },
    {
      key: "mtdOrders",
      header: t("mtdOrders"),
      align: "right",
      cell: (r) => money(r.mtdOrderValue),
    },
    {
      key: "live",
      header: <span className="sr-only">{t("openLive")}</span>,
      cell: (r) =>
        r.type === "AREA" ? (
          <Link
            href={`/live?node=${r.id}`}
            onClick={(e) => e.stopPropagation()}
            className="text-brand-700 text-sm underline"
          >
            {t("openLive")}
          </Link>
        ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("overviewTitle")} subtitle={t("overviewSubtitle")} />
      <nav aria-label={t("breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm">
        <Link href="/overview" className="text-brand-700 underline">
          {t("top")}
        </Link>
        {data?.path.map((p, i) => (
          <span key={p.id} className="inline-flex items-center gap-1">
            <ChevronRight className="size-4 text-slate-400" aria-hidden />
            {i === data.path.length - 1 ? (
              <span aria-current="page" className="font-medium text-slate-900">
                {p.name}
              </span>
            ) : (
              <Link href={`/overview?node=${p.id}`} className="text-brand-700 underline">
                {p.name}
              </Link>
            )}
          </span>
        ))}
      </nav>
      {isError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t("loadError")}
        </p>
      )}
      {isLoading || !data ? (
        <p className="text-sm text-slate-500">{t("loading")}</p>
      ) : (
        <>
          <KpiCards kpis={data.totals} />
          <p className="text-sm text-slate-600">
            {t("mtdLine", { calls: data.totals.mtdCalls, value: money(data.totals.mtdOrderValue) })}
          </p>
          <Table
            columns={columns}
            rows={data.rows}
            getRowKey={(r) => r.id}
            caption={t("overviewTitle")}
            emptyMessage={t("noUnits")}
            onRowClick={open}
          />
        </>
      )}
    </div>
  );
}
