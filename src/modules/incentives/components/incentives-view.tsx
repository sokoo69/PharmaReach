"use client";

import { Medal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { dhakaDate } from "@/lib/dates";
import { Pct } from "@/modules/targets/components/targets-view";
import { TARGET_TYPES, type TargetType } from "@/modules/targets/schema";
import { useGetAchievementQuery, useGetIncentiveDetailQuery, useGetLeaderboardQuery } from "../api";
import type { LeaderboardRow, MpoAchievement } from "../schema";
import { Breakdown, useMoney } from "./breakdown";
import { PeriodPanel } from "./period-panel";
import { PolicyPanel } from "./policy-panel";

type Tab = "leaderboard" | "achievement" | "rule";

/** Managers: leaderboard, live achievement, incentive periods and disputes; the policy (proposed, NSM-approved). */
export function IncentivesView({
  userId,
  canManage,
  canApprove,
}: {
  userId: string;
  canManage: boolean;
  canApprove: boolean;
}) {
  const t = useTranslations("incentives");
  const [tab, setTab] = useState<Tab>("leaderboard");
  const [month, setMonth] = useState(() => dhakaDate(new Date()).slice(0, 7));
  const tabs: Tab[] =
    canManage || canApprove
      ? ["leaderboard", "achievement", "rule"]
      : ["leaderboard", "achievement"];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="flex flex-wrap items-end gap-4">
        <div
          role="tablist"
          aria-label={t("title")}
          className="flex flex-1 gap-1 border-b border-slate-200"
        >
          {tabs.map((k) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                "-mb-px h-11 border-b-2 px-4 text-sm font-medium",
                tab === k
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-slate-600 hover:text-slate-900",
              )}
            >
              {t(`tabs.${k}`)}
            </button>
          ))}
        </div>
        {tab !== "rule" && (
          <Input
            type="month"
            label={t("month")}
            value={month}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
          />
        )}
      </div>
      {tab === "leaderboard" && <Leaderboard month={month} />}
      {tab === "achievement" && (
        <Achievement month={month} canManage={canManage} canApprove={canApprove} />
      )}
      {tab === "rule" && (
        <PolicyPanel userId={userId} canManage={canManage} canApprove={canApprove} />
      )}
    </div>
  );
}

function Leaderboard({ month }: { month: string }) {
  const t = useTranslations("incentives");
  const tTypes = useTranslations("targets.types");
  const money = useMoney();
  const [basis, setBasis] = useState<TargetType>("SECONDARY");
  const [level, setLevel] = useState<"MPO" | "AREA">("MPO");
  const { data, isFetching } = useGetLeaderboardQuery({ month, basis, level });
  const columns: Column<LeaderboardRow>[] = [
    {
      key: "rank",
      header: t("rank"),
      cell: (r) => (
        <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
          {r.rank <= 3 && r.pct !== null && (
            <Medal
              className={cn(
                "size-4",
                r.rank === 1
                  ? "text-amber-500"
                  : r.rank === 2
                    ? "text-slate-400"
                    : "text-amber-700",
              )}
              aria-hidden
            />
          )}
          <Num value={r.rank} />
        </span>
      ),
    },
    {
      key: "name",
      header: level === "MPO" ? t("mpo") : t("area"),
      cell: (r) => (
        <span>
          <span className="font-medium text-slate-900">{r.name}</span>{" "}
          <span className="text-slate-500">{r.code}</span>
        </span>
      ),
    },
    ...(level === "AREA"
      ? [
          {
            key: "people",
            header: t("people"),
            align: "right" as const,
            cell: (r: LeaderboardRow) => r.people,
          },
        ]
      : []),
    { key: "target", header: t("target"), align: "right", cell: (r) => money(r.target) },
    { key: "achieved", header: t("achieved"), align: "right", cell: (r) => money(r.achieved) },
    { key: "pct", header: t("pct"), cell: (r) => <Pct pct={r.pct} /> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={t("basis")}
          value={basis}
          onChange={(e) => setBasis(e.target.value as TargetType)}
          options={TARGET_TYPES.map((v) => ({ value: v, label: tTypes(v) }))}
        />
        <div className="flex gap-1.5" role="group" aria-label={t("level")}>
          {(["MPO", "AREA"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={level === l}
              onClick={() => setLevel(l)}
              className={
                level === l
                  ? "bg-brand-600 h-11 rounded-md px-4 text-sm font-medium text-white"
                  : "h-11 rounded-md bg-slate-100 px-4 text-sm text-slate-700"
              }
            >
              {t(`levels.${l}`)}
            </button>
          ))}
        </div>
      </div>
      <Table
        columns={columns}
        rows={data ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t("tabs.leaderboard")}
        emptyMessage={t("empty")}
      />
    </div>
  );
}

function Achievement({
  month,
  canManage,
  canApprove,
}: {
  month: string;
  canManage: boolean;
  canApprove: boolean;
}) {
  const t = useTranslations("incentives");
  const tTypes = useTranslations("targets.types");
  const tCommon = useTranslations("common");
  const money = useMoney();
  const { data, isFetching } = useGetAchievementQuery(month);
  const [open, setOpen] = useState<MpoAchievement | null>(null);
  const both = (l: MpoAchievement["primary"]) => (
    <span className="inline-flex flex-col items-end">
      <Pct pct={l.pct} />
      <span className="text-xs text-slate-500">{money(l.achieved)}</span>
    </span>
  );
  const columns: Column<MpoAchievement>[] = [
    {
      key: "mpo",
      header: t("mpo"),
      cell: (r) => (
        <span>
          <span className="font-medium text-slate-900">{r.mpo.name}</span>{" "}
          <span className="text-slate-500">{r.territory.code}</span>
        </span>
      ),
    },
    { key: "area", header: t("area"), cell: (r) => r.area?.code ?? "—" },
    { key: "secondary", header: t("secondary"), align: "right", cell: (r) => both(r.secondary) },
    { key: "primary", header: t("primary"), align: "right", cell: (r) => both(r.primary) },
    {
      key: "estimate",
      header: t("estimate"),
      align: "right",
      cell: (r) => (r.estimate === null ? "—" : money(r.estimate)),
    },
    {
      key: "calculated",
      header: t("calculated"),
      align: "right",
      cell: (r) => (r.calculated ? money(r.calculated.amount) : "—"),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p className="flex-1 text-slate-600">
          {data?.rule
            ? t("ruleSummary", {
                thresholdPct: Number(data.rule.thresholdPct),
                ratePct: Number(data.rule.ratePct),
                basis: tTypes(data.rule.basis),
              })
            : t("noRule")}
        </p>
      </div>
      {canManage && <PeriodPanel month={month} hasRule={!!data?.rule} canApprove={canApprove} />}
      <Table
        columns={columns}
        rows={data?.rows ?? []}
        getRowKey={(r) => r.mpo.id}
        loading={isFetching && !data}
        caption={t("tabs.achievement")}
        emptyMessage={t("empty")}
        onRowClick={setOpen}
      />
      {open && (
        <Modal
          open
          size="lg"
          title={t("breakdownOf", { name: open.mpo.name })}
          onClose={() => setOpen(null)}
          footer={
            <Button variant="ghost" onClick={() => setOpen(null)}>
              {tCommon("close")}
            </Button>
          }
        >
          <Detail month={month} mpoId={open.mpo.id} />
        </Modal>
      )}
    </div>
  );
}

function Detail({ month, mpoId }: { month: string; mpoId: string }) {
  const t = useTranslations("incentives");
  const { data } = useGetIncentiveDetailQuery({ month, mpoId });
  if (!data) return <p className="text-sm text-slate-500">{t("loading")}</p>;
  const shown = data.result?.breakdown ?? data.live;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-slate-500">
        {data.result ? t("showingCalculated") : t("showingLive")}
      </p>
      {shown ? (
        <Breakdown data={shown} />
      ) : (
        <p className="text-sm text-slate-500">{t("noTerritory")}</p>
      )}
    </div>
  );
}
