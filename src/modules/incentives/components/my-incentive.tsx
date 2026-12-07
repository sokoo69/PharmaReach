"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { addDays, dhakaDate } from "@/lib/dates";
import { useOnline } from "@/lib/offline/hooks";
import { useGetIncentiveDetailQuery } from "../api";
import { Breakdown, useMoney } from "./breakdown";

const shiftMonth = (month: string, by: number) => addDays(`${month}-15`, by * 30).slice(0, 7);

/** MPO: own achievement this month (live) and the calculated incentive with its breakdown. */
export function MyIncentive() {
  const t = useTranslations("incentives");
  const format = useFormatter();
  const money = useMoney();
  const online = useOnline();
  const thisMonth = dhakaDate(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState<"live" | "result">("live");
  const { data } = useGetIncentiveDetailQuery({ month }, { skip: !online });
  if (!online) {
    return (
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{t("needOnline")}</p>
    );
  }
  const shown = view === "result" && data?.result ? data.result.breakdown : data?.live;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-semibold text-slate-900">{t("myTitle")}</h1>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("prevMonth")}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        <span className="text-sm font-medium text-slate-700">
          {format.dateTime(new Date(`${month}-15T00:00:00Z`), {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("nextMonth")}
          disabled={month >= thisMonth}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
      {!data ? (
        <p className="text-sm text-slate-500">{t("loading")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">{t("estimate")}</p>
              <p className="text-lg font-semibold tabular-nums">
                {data.live?.incentive ? money(data.live.incentive.amount) : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">{t("calculated")}</p>
              <p className="text-lg font-semibold tabular-nums">
                {data.result ? money(data.result.amount) : "—"}
              </p>
              {data.result && (
                <p className="text-xs text-slate-500">
                  {format.dateTime(new Date(data.result.calculatedAt), { dateStyle: "medium" })}
                </p>
              )}
            </div>
          </div>
          {data.result && (
            <div className="flex gap-1.5" role="group" aria-label={t("breakdown")}>
              {(["live", "result"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={
                    view === v
                      ? "bg-brand-600 h-9 rounded-full px-3 text-sm font-medium text-white"
                      : "h-9 rounded-full bg-slate-100 px-3 text-sm text-slate-700"
                  }
                >
                  {t(`views.${v}`)}
                </button>
              ))}
            </div>
          )}
          {shown ? (
            <Breakdown data={shown} />
          ) : (
            <p className="text-sm text-slate-500">{t("noTerritory")}</p>
          )}
        </>
      )}
    </div>
  );
}
