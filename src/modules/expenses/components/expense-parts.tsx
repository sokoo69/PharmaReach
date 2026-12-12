"use client";

import { Building2, Stethoscope } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Num } from "@/components/ui/num";
import type { ExpenseStatus, RouteStopDto } from "../schema";

const TONE = {
  SUBMITTED: "warning",
  APPROVED: "brand",
  REJECTED: "danger",
  REIMBURSED: "neutral",
} as const;

export function ExpenseStatusBadge({ status }: { status: ExpenseStatus }) {
  const t = useTranslations("expenses.status");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}

export function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

/** The day's route: each valid check-in with the km from the previous one. */
export function RouteStops({ stops }: { stops: RouteStopDto[] }) {
  const t = useTranslations("expenses");
  const format = useFormatter();
  if (!stops.length) return <p className="text-sm text-slate-500">{t("noRoute")}</p>;
  return (
    <ol className="flex flex-col gap-1 text-sm">
      {stops.map((s, i) => {
        const Icon = s.kind === "doctor" ? Stethoscope : Building2;
        return (
          <li key={s.dcrId} className="flex items-center gap-2">
            <span className="w-5 text-right text-xs text-slate-400">
              <Num value={i + 1} />
            </span>
            <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
            <span className="flex-1 truncate text-slate-900">{s.name}</span>
            <span className="text-xs text-slate-500">
              {format.dateTime(new Date(s.at), { timeStyle: "short", timeZone: "Asia/Dhaka" })}
            </span>
            <span className="w-20 text-right text-xs text-slate-600 tabular-nums">
              {s.legKm === null ? t("start") : t("legKm", { km: Number(s.legKm) })}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** DA, TA and total lines of a claim or preview. */
export function AmountLines(props: {
  km: string;
  routeKm: string;
  capped: boolean;
  outstation: boolean;
  da: string;
  ta: string;
  total: string;
  taPerKm?: string;
}) {
  const t = useTranslations("expenses");
  const money = useMoney();
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
      <dt className="text-slate-600">
        {t("da")} · {props.outstation ? t("outstation") : t("headquarter")}
      </dt>
      <dd className="text-right tabular-nums">{money(props.da)}</dd>
      <dt className="text-slate-600">
        {t("ta")} ·{" "}
        {props.taPerKm
          ? t("kmAtRate", { km: Number(props.km), rate: money(props.taPerKm) })
          : t("kmOnly", { km: Number(props.km) })}
        {props.capped && (
          <span className="block text-xs text-amber-700">
            {t("capped", { route: Number(props.routeKm) })}
          </span>
        )}
      </dt>
      <dd className="text-right tabular-nums">{money(props.ta)}</dd>
      <dt className="border-t border-slate-100 pt-1 font-semibold text-slate-900">{t("total")}</dt>
      <dd className="border-t border-slate-100 pt-1 text-right font-semibold tabular-nums">
        {money(props.total)}
      </dd>
    </dl>
  );
}
