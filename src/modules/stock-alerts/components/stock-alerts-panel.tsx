"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayToDate } from "@/lib/dates";
import { useListStockAlertsQuery, useRunStockAlertsMutation } from "../api";

const TONE = { EXPIRED: "danger", NEAR_EXPIRY: "warning", LOW_STOCK: "warning" } as const;
const SHOWN = 8;

/** Open depot stock alerts (from the daily check), most urgent first. */
export function StockAlertsPanel({ canRun }: { canRun: boolean }) {
  const t = useTranslations("stockAlerts");
  const format = useFormatter();
  const { data } = useListStockAlertsQuery({});
  const [run, running] = useRunStockAlertsMutation();
  const [all, setAll] = useState(false);
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  const alerts = data ?? [];
  const shown = all ? alerts : alerts.slice(0, SHOWN);
  return (
    <section
      aria-labelledby="stock-alerts-title"
      className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="stock-alerts-title"
          className="flex flex-1 items-center gap-2 font-semibold text-slate-900"
        >
          <AlertTriangle className="size-4 text-amber-600" aria-hidden />
          {t("title", { count: alerts.length })}
        </h2>
        {canRun && (
          <Button
            variant="secondary"
            size="sm"
            loading={running.isLoading}
            onClick={() => void run()}
          >
            <RefreshCw className="size-4" aria-hidden />
            {t("checkNow")}
          </Button>
        )}
      </div>
      <p className="text-xs text-slate-500">{t("hint")}</p>
      {!alerts.length ? (
        <p className="text-slate-600">{t("none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {shown.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <Badge tone={TONE[a.kind]}>{t(`kinds.${a.kind}`)}</Badge>
              <span className="font-medium text-slate-900">{a.product.name}</span>
              <span className="text-slate-500">{a.depot.name}</span>
              <span className="ml-auto text-slate-700">
                {a.kind === "LOW_STOCK"
                  ? t("low", { qty: a.qty, threshold: a.threshold })
                  : t("batch", {
                      batchNo: a.batch?.batchNo ?? "",
                      expiry: a.batch ? day(a.batch.expiry) : "",
                      qty: a.qty,
                    })}
              </span>
            </li>
          ))}
        </ul>
      )}
      {alerts.length > SHOWN && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? t("showLess") : t("showAll", { count: alerts.length })}
        </Button>
      )}
    </section>
  );
}
