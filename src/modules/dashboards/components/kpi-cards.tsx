"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Kpis } from "../schema";

/** Today's team KPIs as cards. */
export function KpiCards({ kpis }: { kpis: Kpis }) {
  const t = useTranslations("dashboards.kpi");
  const format = useFormatter();
  const pct = (v: number | null) => (v === null ? "—" : `${format.number(v)}%`);
  const cards = [
    {
      key: "active",
      value: `${format.number(kpis.active)} / ${format.number(kpis.people)}`,
      hint: t("activeHint", { leave: kpis.onLeave, notStarted: kpis.notStarted }),
    },
    {
      key: "calls",
      value: format.number(kpis.calls),
      hint: t("callsHint", { valid: kpis.valid, unplanned: kpis.unplanned }),
    },
    {
      key: "plan",
      value: pct(kpis.planPct),
      hint: t("planHint", { done: kpis.plannedDone, planned: kpis.planned }),
    },
    { key: "valid", value: pct(kpis.validPct), hint: t("validHint") },
    {
      key: "avgCalls",
      value: kpis.avgCalls === null ? "—" : format.number(kpis.avgCalls),
      hint: t("avgCallsHint"),
    },
    {
      key: "orders",
      value: format.number(Number(kpis.orderValueToday), { style: "currency", currency: "BDT" }),
      hint: t("ordersHint", { count: kpis.ordersToday }),
    },
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cards.map((c) => (
        <div key={c.key} className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">{t(c.key)}</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{c.value}</p>
          <p className="mt-1 text-xs text-slate-500">{c.hint}</p>
        </div>
      ))}
    </div>
  );
}
