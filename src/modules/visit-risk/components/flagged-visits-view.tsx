"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { useListFieldPeopleQuery } from "@/modules/plan-deviation/api";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListVisitRisksQuery, type RiskListArgs } from "../api";
import { RISK_LEVELS, RISK_STATUSES, type RiskLevel, type RiskStatus } from "../schema";
import { RiskCard } from "./risk-card";

const PAGE_SIZE = 20;

/** Managers: visits with fake-visit signals, the most suspicious first. */
export function FlaggedVisitsView() {
  const t = useTranslations("visitRisk");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data: people = [] } = useListFieldPeopleQuery();
  const [status, setStatus] = useState<RiskStatus>("PENDING");
  const [filters, setFilters] = useState<Omit<RiskListArgs, "status" | "page">>({});
  const [page, setPage] = useState(1);
  const set = (patch: typeof filters) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const { data, error } = useListVisitRisksQuery({ ...filters, status, page, pageSize: PAGE_SIZE });
  const total = data?.meta.total ?? 0;
  // Deciding the last card of the last page leaves it empty: step back.
  if (data && page > 1 && !data.items.length && total > 0) setPage(Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="flex flex-wrap gap-2">
        {RISK_STATUSES.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={status === s ? "primary" : "secondary"}
            aria-pressed={status === s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            {t(`status.${s}`)}
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label={t("person")}
          value={filters.userId ?? ""}
          onChange={(e) => set({ userId: e.target.value || undefined })}
          placeholder={t("everyone")}
          options={people.map((p) => ({ value: p.id, label: `${p.name} · ${p.territoryCode}` }))}
        />
        <Select
          label={t("risk")}
          value={filters.level ?? ""}
          onChange={(e) => set({ level: (e.target.value || undefined) as RiskLevel | undefined })}
          placeholder={t("allLevels")}
          options={RISK_LEVELS.map((l) => ({ value: l, label: t(`level.${l}`) }))}
        />
        <Input
          type="date"
          label={t("from")}
          value={filters.from ?? ""}
          max={filters.to}
          onChange={(e) => set({ from: e.target.value || undefined })}
        />
        <Input
          type="date"
          label={t("to")}
          value={filters.to ?? ""}
          min={filters.from}
          onChange={(e) => set({ to: e.target.value || undefined })}
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : data.items.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t(status === "PENDING" ? "emptyPending" : "emptyDecided")}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {data.items.map((r) => (
              <li key={r.id}>
                <RiskCard risk={r} />
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
