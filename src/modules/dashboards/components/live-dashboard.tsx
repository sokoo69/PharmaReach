"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Num } from "@/components/ui/num";
import { Table, type Column } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { useGetLiveTeamQuery } from "../api";
import type { PersonRow, PersonStatus } from "../schema";
import { KpiCards } from "./kpi-cards";
import { useLiveStream } from "./use-live-stream";

const TeamMap = dynamic(() => import("./team-map"), {
  ssr: false,
  loading: () => <div className="h-[420px] animate-pulse rounded-lg bg-slate-100" />,
});

const POLL_MS = 60_000;
const STATUS_TONE: Record<PersonStatus, "brand" | "warning" | "neutral" | "danger"> = {
  IN_VISIT: "brand",
  ACTIVE: "brand",
  ON_LEAVE: "neutral",
  NOT_STARTED: "warning",
};

/** Area Manager live view: team check-ins on a map, calls vs plan per MPO, KPI cards. */
export function LiveDashboard({ node }: { node?: string }) {
  const t = useTranslations("dashboards");
  const format = useFormatter();
  const [connected, setConnected] = useState(false);
  const { data, isLoading, isError, refetch } = useGetLiveTeamQuery(node, {
    // Server-sent events drive updates; poll only while the stream is down.
    pollingInterval: connected ? 0 : POLL_MS,
    refetchOnFocus: true,
  });
  const onUpdate = useCallback(() => void refetch(), [refetch]);
  const live = useLiveStream(node, onUpdate);
  if (live !== connected) setConnected(live);
  const [selected, setSelected] = useState<string | null>(null);
  const time = (iso: string) => format.dateTime(new Date(iso), { timeStyle: "short" });

  const columns: Column<PersonRow>[] = [
    {
      key: "name",
      header: t("mpo"),
      cell: (r) => (
        <span>
          <span className="font-medium text-slate-900">{r.name}</span>{" "}
          <span className="text-slate-500">{r.territory.code}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: t("status"),
      cell: (r) => <Badge tone={STATUS_TONE[r.status]}>{t(`statuses.${r.status}`)}</Badge>,
    },
    {
      key: "plan",
      header: t("callsVsPlan"),
      cell: (r) => <PlanBar done={r.plannedDone} planned={r.planned} />,
    },
    {
      key: "calls",
      header: t("calls"),
      align: "right",
      cell: (r) => (
        <span className="tabular-nums">
          <Num value={r.calls} />
          {r.unplanned > 0 && (
            <span className="text-xs text-slate-500"> ({t("unplannedN", { n: r.unplanned })})</span>
          )}
        </span>
      ),
    },
    {
      key: "valid",
      header: t("valid"),
      align: "right",
      cell: (r) => (
        <span className={cn("tabular-nums", r.valid < r.calls && "text-red-700")}>
          <Num value={r.valid} />
        </span>
      ),
    },
    {
      key: "last",
      header: t("lastCheckIn"),
      cell: (r) => (r.lastCheckInAt ? time(r.lastCheckInAt) : "—"),
    },
    {
      key: "orders",
      header: t("ordersToday"),
      align: "right",
      cell: (r) =>
        r.orders
          ? format.number(Number(r.orderValue), { style: "currency", currency: "BDT" })
          : "—",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={data?.node ? t("liveTitleOf", { name: data.node.name }) : t("liveTitle")}
        subtitle={t("liveSubtitle")}
        actions={
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5" role="status">
              <span
                aria-hidden
                className={cn(
                  "size-2 rounded-full",
                  connected ? "animate-pulse bg-emerald-500" : "bg-slate-400",
                )}
              />
              {connected ? t("liveOn") : t("liveOff")}
            </span>
            {data && <span>{t("updatedAt", { time: time(data.generatedAt) })}</span>}
            {node && (
              <Link href="/overview" className="text-brand-700 underline">
                {t("backToOverview")}
              </Link>
            )}
          </div>
        }
      />
      {isError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t("loadError")}
        </p>
      )}
      {isLoading || !data ? (
        <p className="text-sm text-slate-500">{t("loading")}</p>
      ) : (
        <>
          <KpiCards kpis={data.kpis} />
          <section className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 text-sm font-semibold text-slate-900">{t("mapTitle")}</h2>
              {selected && (
                <button
                  type="button"
                  className="text-brand-700 text-xs underline"
                  onClick={() => setSelected(null)}
                >
                  {t("showAll")}
                </button>
              )}
            </div>
            {data.points.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                {t("noCheckIns")}
              </p>
            ) : (
              <TeamMap
                points={data.points}
                selected={selected}
                labels={{
                  title: t("mapTitle"),
                  invalid: t("invalid"),
                  open: t("inVisit"),
                  planned: t("planned"),
                  unplanned: t("unplanned"),
                  time,
                }}
              />
            )}
            <p className="text-xs text-slate-500">{t("mapLegend")}</p>
          </section>
          <Table
            columns={columns}
            rows={data.people}
            getRowKey={(r) => r.id}
            caption={t("teamTable")}
            emptyMessage={t("noTeam")}
            onRowClick={(r) => setSelected((s) => (s === r.id ? null : r.id))}
          />
        </>
      )}
    </div>
  );
}

export function PlanBar({ done, planned }: { done: number; planned: number }) {
  const t = useTranslations("dashboards");
  if (!planned) return <span className="text-xs text-slate-500">{t("noPlan")}</span>;
  const pct = Math.min(100, Math.round((done / planned) * 100));
  return (
    <span className="inline-flex min-w-32 items-center gap-2">
      <span
        className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={planned}
        aria-valuenow={done}
        aria-label={t("callsVsPlan")}
      >
        <span
          className={cn(
            "block h-full",
            pct >= 80 ? "bg-brand-600" : pct >= 50 ? "bg-amber-500" : "bg-red-500",
          )}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="text-xs text-slate-700 tabular-nums">
        <Num value={done} />/<Num value={planned} />
      </span>
    </span>
  );
}
