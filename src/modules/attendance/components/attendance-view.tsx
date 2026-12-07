"use client";

import { Download } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, type Column } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { dhakaDate } from "@/lib/dates";
import { LeaveList } from "@/modules/leave/components/leave-list";
import { useGetDailyAttendanceQuery, useGetMonthlyAttendanceQuery } from "../api";
import { DAY_STATUSES } from "../rules";
import type { DailyRow, MonthRow } from "../schema";
import { DayStatusBadge, MonthGrid } from "./status-badge";

type Tab = "daily" | "monthly" | "leave";

/** Managers and Accounts/HR: daily table, month summary (CSV), leave approvals. */
export function AttendanceView(props: {
  userId: string;
  canLeave: boolean;
  canDecide: boolean;
  canExport: boolean;
}) {
  const t = useTranslations("attendance");
  const [tab, setTab] = useState<Tab>("daily");
  const tabs: Tab[] = props.canLeave ? ["daily", "monthly", "leave"] : ["daily", "monthly"];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div role="tablist" aria-label={t("title")} className="flex gap-1 border-b border-slate-200">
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
      {tab === "daily" && <Daily />}
      {tab === "monthly" && <Monthly canExport={props.canExport} />}
      {tab === "leave" && <LeaveList userId={props.userId} canDecide={props.canDecide} />}
    </div>
  );
}

function Daily() {
  const t = useTranslations("attendance");
  const format = useFormatter();
  const [day, setDay] = useState(() => dhakaDate(new Date()));
  const { data, isFetching } = useGetDailyAttendanceQuery(day);
  const columns: Column<DailyRow>[] = [
    {
      key: "name",
      header: t("person"),
      cell: (r) => <span className="font-medium text-slate-900">{r.name}</span>,
    },
    { key: "territory", header: t("territory"), cell: (r) => r.territory?.code ?? "—" },
    {
      key: "status",
      header: t("statusCol"),
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          <DayStatusBadge status={r.status} />
          {r.leaveType && (
            <span className="text-xs text-slate-500">{t(`leaveTypes.${r.leaveType}`)}</span>
          )}
        </span>
      ),
    },
    {
      key: "first",
      header: t("firstCheckIn"),
      cell: (r) =>
        r.firstCheckInAt
          ? format.dateTime(new Date(r.firstCheckInAt), {
              timeStyle: "short",
              timeZone: "Asia/Dhaka",
            })
          : "—",
    },
    {
      key: "visits",
      header: t("visits"),
      align: "right",
      cell: (r) => (r.visits ? t("visitsValid", { valid: r.validVisits, total: r.visits }) : "0"),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <Input
          type="date"
          label={t("day")}
          value={day}
          max={dhakaDate(new Date())}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
        {data && (
          <ul className="flex flex-wrap gap-2" aria-label={t("summary")}>
            {DAY_STATUSES.filter((s) => data.counts[s]).map((s) => (
              <li key={s} className="inline-flex items-center gap-1 text-sm">
                <DayStatusBadge status={s} /> {data.counts[s]}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Table
        columns={columns}
        rows={data?.rows ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t("tabs.daily")}
        emptyMessage={t("emptyDay")}
      />
    </div>
  );
}

function Monthly({ canExport }: { canExport: boolean }) {
  const t = useTranslations("attendance");
  const [month, setMonth] = useState(() => dhakaDate(new Date()).slice(0, 7));
  const [open, setOpen] = useState<MonthRow | null>(null);
  const { data, isFetching } = useGetMonthlyAttendanceQuery({ month });
  const num = (key: keyof MonthRow["counts"]) => (r: MonthRow) => r.counts[key];
  const columns: Column<MonthRow>[] = [
    {
      key: "name",
      header: t("person"),
      cell: (r) => <span className="font-medium text-slate-900">{r.name}</span>,
    },
    { key: "territory", header: t("territory"), cell: (r) => r.territory?.code ?? "—" },
    { key: "p", header: t("status.PRESENT"), align: "right", cell: num("PRESENT") },
    { key: "l", header: t("status.LATE"), align: "right", cell: num("LATE") },
    { key: "lv", header: t("status.ON_LEAVE"), align: "right", cell: num("ON_LEAVE") },
    {
      key: "a",
      header: t("status.ABSENT"),
      align: "right",
      cell: (r) => (
        <span className={r.counts.ABSENT ? "font-semibold text-red-700" : undefined}>
          {r.counts.ABSENT}
        </span>
      ),
    },
    { key: "w", header: t("workdays"), align: "right", cell: num("workdays") },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <Input
          type="month"
          label={t("month")}
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        {canExport && (
          <a
            href={`/api/v1/attendance/monthly?month=${month}&format=csv`}
            className="text-brand-700 inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium hover:underline"
          >
            <Download className="size-4" aria-hidden />
            {t("exportCsv")}
          </a>
        )}
      </div>
      <Table
        columns={columns}
        rows={data?.rows ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t("tabs.monthly")}
        emptyMessage={t("emptyMonth")}
        onRowClick={setOpen}
      />
      {open && data && (
        <Modal
          open
          size="lg"
          title={t("monthOf", { name: open.name })}
          onClose={() => setOpen(null)}
        >
          <MonthGrid days={data.days} statuses={open.days} />
        </Modal>
      )}
    </div>
  );
}
