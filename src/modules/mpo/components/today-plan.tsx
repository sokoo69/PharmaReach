"use client";

import { ChevronRight, Stethoscope, Store } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { useOfflineToday } from "@/lib/offline/hooks";

/** Today's planned calls from IndexedDB, so it works offline. `limit` shortens it for Home. */
export function TodayPlan({ limit }: { limit?: number }) {
  const t = useTranslations("mpo");
  const tPlans = useTranslations("tourPlans");
  const format = useFormatter();
  const { data: plan, loading } = useOfflineToday();
  const today = dhakaDate(new Date());
  const stale = plan && plan.date !== today;
  const items = plan && !stale ? plan.items : [];
  const shown = limit ? items.slice(0, limit) : items;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("todayTitle")}</h2>
        {plan?.planStatus && !stale && (
          <Badge tone={plan.planStatus === "APPROVED" ? "brand" : "warning"}>
            {tPlans(`status.${plan.planStatus}`)}
          </Badge>
        )}
      </div>
      <p className="text-sm text-slate-500">
        {format.dateTime(dayToDate(today), {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        })}
      </p>
      {loading ? null : stale ? (
        <p className="text-sm text-amber-700">{t("todayStale")}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">{plan ? t("todayEmpty") : t("todayUnknown")}</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {shown.map((item, i) => {
            const Icon = item.kind === "DOCTOR" ? Stethoscope : Store;
            return (
              <li key={item.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="w-5 text-center text-xs font-semibold text-slate-400">
                  {i + 1}
                </span>
                <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {item.doctorClass && <Badge>{item.doctorClass}</Badge>}
                    <span className="truncate font-medium text-slate-900">{item.name}</span>
                  </div>
                  <span className="block truncate text-xs text-slate-500">{item.detail}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {limit && items.length > limit && (
        <Link
          href="/m/plan"
          className="text-brand-700 flex items-center gap-1 self-start text-sm font-medium"
        >
          {t("seeAll", { count: items.length })}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </section>
  );
}
