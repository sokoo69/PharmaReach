"use client";

import { ChevronLeft, ChevronRight, Flag } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { addDays, dhakaDate } from "@/lib/dates";
import { useOnline } from "@/lib/offline/hooks";
import { useCreateIncentiveDisputeMutation, useGetIncentiveDetailQuery } from "../api";
import type { MpoDetail } from "../schema";
import { Breakdown, useMoney } from "./breakdown";
import { NoteDialog } from "./note-dialog";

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
              {data.result && data.paidOn && (
                <p className="text-brand-700 text-xs font-medium">
                  {t("paidOn", {
                    when: format.dateTime(new Date(`${data.paidOn}T00:00:00+06:00`), {
                      dateStyle: "medium",
                    }),
                  })}
                </p>
              )}
            </div>
          </div>
          {data.result && <DisputeBox month={month} detail={data} />}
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

/** Flag a disagreement with the calculated incentive (open months only), and see the response. */
function DisputeBox({ month, detail }: { month: string; detail: MpoDetail }) {
  const t = useTranslations("incentives.dispute");
  const format = useFormatter();
  const [create, creating] = useCreateIncentiveDisputeMutation();
  const [open, setOpen] = useState(false);
  const d = detail.dispute;
  const canFlag = detail.periodStatus === "OPEN" && d?.status !== "OPEN";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
      {d && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="flex-1 font-medium text-slate-900">{t("yours")}</span>
            <Badge
              tone={d.status === "OPEN" ? "warning" : d.status === "RESOLVED" ? "brand" : "danger"}
            >
              {t(`status.${d.status}`)}
            </Badge>
          </div>
          <p className="text-slate-700">{d.reason}</p>
          {d.resolutionNote && (
            <p className="text-xs text-slate-600">
              {t("response", {
                name: d.resolvedBy ?? "",
                when: d.resolvedAt
                  ? format.dateTime(new Date(d.resolvedAt), { dateStyle: "medium" })
                  : "",
                note: d.resolutionNote,
              })}
            </p>
          )}
        </div>
      )}
      {detail.periodStatus === "FROZEN" ? (
        <p className="text-xs text-slate-500">{t("frozen")}</p>
      ) : (
        canFlag && (
          <Button variant="secondary" size="lg" onClick={() => setOpen(true)}>
            <Flag className="size-4" aria-hidden />
            {t("flag")}
          </Button>
        )
      )}
      {open && (
        <NoteDialog
          title={t("flag")}
          intro={<p className="text-slate-600">{t("help")}</p>}
          label={t("reason")}
          submitLabel={t("submit")}
          minLength={5}
          loading={creating.isLoading}
          error={creating.error}
          onClose={() => setOpen(false)}
          onSubmit={async (reason) => {
            const res = await create({ month, reason });
            if (!("error" in res)) setOpen(false);
          }}
        />
      )}
    </div>
  );
}
