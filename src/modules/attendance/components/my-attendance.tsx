"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { addDays, dhakaDate } from "@/lib/dates";
import { useOnline } from "@/lib/offline/hooks";
import { LeaveForm } from "@/modules/leave/components/leave-form";
import { LeaveList } from "@/modules/leave/components/leave-list";
import { useGetMonthlyAttendanceQuery } from "../api";
import { DayStatusBadge, MonthGrid } from "./status-badge";

const shiftMonth = (month: string, by: number) => addDays(`${month}-15`, by * 30).slice(0, 7);

/** MPO: own attendance calendar, own leave requests and a new-request form. */
export function MyAttendance({ userId }: { userId: string }) {
  const t = useTranslations("attendance");
  const tLeave = useTranslations("leave");
  const format = useFormatter();
  const online = useOnline();
  const thisMonth = dhakaDate(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [asking, setAsking] = useState(false);
  const { data } = useGetMonthlyAttendanceQuery({ month, userId }, { skip: !online });
  const me = data?.rows[0];
  if (!online) {
    return (
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{t("needOnline")}</p>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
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
        ) : !me ? (
          <p className="text-sm text-slate-500">{t("notAssignedMonth")}</p>
        ) : (
          <>
            <ul className="flex flex-wrap gap-2 text-sm">
              {(["PRESENT", "LATE", "ON_LEAVE", "ABSENT"] as const).map((s) => (
                <li key={s} className="inline-flex items-center gap-1">
                  <DayStatusBadge status={s} /> {me.counts[s]}
                </li>
              ))}
            </ul>
            <MonthGrid days={data.days} statuses={me.days} />
          </>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">{tLeave("myTitle")}</h2>
          <Button size="sm" onClick={() => setAsking(true)}>
            <Plus className="size-4" aria-hidden />
            {tLeave("new")}
          </Button>
        </div>
        <LeaveList userId={userId} canDecide={false} mine />
      </section>
      {asking && (
        <Modal open title={tLeave("new")} onClose={() => setAsking(false)}>
          <LeaveForm onDone={() => setAsking(false)} />
        </Modal>
      )}
    </div>
  );
}
