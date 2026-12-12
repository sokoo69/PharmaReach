"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Num } from "@/components/ui/num";
import { dayToDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetStockQuery } from "../api";

/** One MPO's samples in hand by product and batch, plus this month's allocation. Mobile-first. */
export function StockView({ userId }: { userId?: string }) {
  const t = useTranslations("samples");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetStockQuery(userId);
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  const monthLabel = (m: string) => dates.monthYear(m);

  if (error)
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  if (!data) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  const total = data.lines.reduce((n, l) => n + l.qty, 0);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("inHand", { count: total })}</h2>
        {data.lines.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
            {t("noStock")}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {data.lines.map((l) => (
              <li key={l.batch.id} className="flex min-h-14 items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{l.product.name}</p>
                  <p className="text-xs text-slate-500">
                    {t("batchExpiry", { batch: l.batch.batchNo, date: day(l.batch.expiry) })}
                  </p>
                </div>
                {l.batch.expired ? (
                  <Badge tone="danger">{t("expired")}</Badge>
                ) : (
                  l.batch.nearExpiry && <Badge tone="warning">{t("nearExpiry")}</Badge>
                )}
                <span className="w-12 text-right text-lg font-semibold text-slate-900">
                  <Num value={l.qty} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {t("allocatedFor", { month: monthLabel(data.month) })}
        </h2>
        {data.allocated.length === 0 ? (
          <p className="text-sm text-slate-500">{t("noAllocation")}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
            {data.allocated.map((a) => (
              <li key={a.product.id} className="flex items-center justify-between px-3 py-2">
                <span className="text-slate-900">{a.product.name}</span>
                <span className="font-semibold text-slate-900">
                  <Num value={a.qty} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
