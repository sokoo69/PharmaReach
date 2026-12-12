"use client";

import { Wallet } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useAccountsOverviewQuery } from "../api";
import type { AccountsOverview, ClaimTotals, PayoutRow, PendingExpenseRow } from "../schema";
import { PayoutDialog } from "./payout-dialog";

export function AccountsView({ canPay }: { canPay: boolean }) {
  const t = useTranslations("accounts");
  const format = useFormatter();
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const [month, setMonth] = useState(() => dhakaDate(new Date()).slice(0, 7));
  const [paying, setPaying] = useState<PayoutRow | null>(null);
  const { data, error, isFetching } = useAccountsOverviewQuery(month);

  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  const monthName = (m: string) => dates.monthYear(m);
  const claims = (c: ClaimTotals) =>
    c.count === 0 ? (
      "—"
    ) : (
      <span className="flex flex-col">
        <span className="font-medium">{money(c.total)}</span>
        <span className="text-xs text-slate-500">{t("claims", { count: c.count })}</span>
      </span>
    );

  const expenseColumns: Column<PendingExpenseRow>[] = [
    {
      key: "mpo",
      header: t("mpo"),
      cell: (r) => <span className="font-medium text-slate-900">{r.mpo.name}</span>,
    },
    { key: "oldest", header: t("oldest"), cell: (r) => day(r.oldestDay) },
    { key: "waiting", header: t("waiting"), align: "right", cell: (r) => claims(r.waiting) },
    { key: "payable", header: t("payable"), align: "right", cell: (r) => claims(r.payable) },
  ];
  const payoutStatus = (r: PayoutRow) => {
    if (r.paid) {
      return (
        <span className="flex flex-col items-start gap-1">
          <Badge tone="brand">{t("paid")}</Badge>
          <span className="text-xs text-slate-500">
            {t("paidLine", { when: day(r.paid.on), reference: r.paid.reference })}
          </span>
        </span>
      );
    }
    if (r.status === "OPEN") return <Badge>{t("open")}</Badge>;
    return r.people > 0 ? <Badge tone="warning">{t("toPay")}</Badge> : t("nothing");
  };
  const payoutColumns: Column<PayoutRow>[] = [
    { key: "month", header: t("month"), cell: (r) => monthName(r.month) },
    { key: "people", header: t("people"), align: "right", cell: (r) => format.number(r.people) },
    { key: "total", header: t("total"), align: "right", cell: (r) => money(r.total) },
    {
      key: "disputes",
      header: t("disputes"),
      align: "right",
      cell: (r) => format.number(r.openDisputes),
    },
    { key: "status", header: t("status"), cell: payoutStatus },
    ...(canPay
      ? [
          {
            key: "pay",
            header: <span className="sr-only">{t("markPaid")}</span>,
            align: "right" as const,
            cell: (r: PayoutRow) =>
              r.status === "FROZEN" && !r.paid && r.people > 0 ? (
                <Button size="sm" variant="secondary" onClick={() => setPaying(r)}>
                  <Wallet className="size-4" aria-hidden />
                  {t("markPaid")}
                </Button>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="w-48">
        <Input
          type="month"
          label={t("month")}
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      {data && <Cards data={data} money={money} />}
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t("expensesTitle")}</h2>
          <Link href="/expenses" className="text-brand-700 ml-auto text-sm hover:underline">
            {t("goExpenses")}
          </Link>
        </div>
        <Table
          columns={expenseColumns}
          rows={data?.expenses.rows ?? []}
          getRowKey={(r) => r.mpo.id}
          loading={isFetching && !data}
          caption={t("expensesTitle")}
          emptyMessage={t("noExpenses")}
        />
        <p className="text-xs text-slate-500">{t("expensesHint")}</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("payoutTitle")}</h2>
        <Table
          columns={payoutColumns}
          rows={data?.payouts ?? []}
          getRowKey={(r) => r.month}
          loading={isFetching && !data}
          caption={t("payoutTitle")}
        />
        <p className="text-xs text-slate-500">{t("payoutHint")}</p>
      </section>
      {data && <AttendanceSection data={data.attendance} />}
      {paying && (
        <PayoutDialog
          month={paying.month}
          monthName={monthName(paying.month)}
          people={paying.people}
          total={money(paying.total)}
          onClose={() => setPaying(null)}
        />
      )}
    </div>
  );
}

function Cards({ data, money }: { data: AccountsOverview; money: (v: string) => string }) {
  const t = useTranslations("accounts");
  const format = useFormatter();
  const { expenses, attendance } = data;
  const { present, late, workdays, onLeave } = attendance.month;
  const cards = [
    ...(["payable", "waiting", "reimbursed"] as const).map((k) => ({
      key: k,
      value: money(expenses[k].total),
      note: t("claims", { count: expenses[k].count }),
    })),
    {
      key: "attendanceRate" as const,
      value:
        attendance.ratePct === null
          ? "—"
          : format.number(attendance.ratePct / 100, {
              style: "percent",
              maximumFractionDigits: 1,
            }),
      note: t("rateHint", { present: present + late, total: workdays - onLeave }),
    },
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c) => (
        <div key={c.key} className="rounded-lg border border-slate-200 bg-white p-4">
          <dt className="text-sm text-slate-500">{t(c.key)}</dt>
          <dd className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{c.value}</dd>
          <dd className="text-xs text-slate-500">{c.note}</dd>
        </div>
      ))}
    </dl>
  );
}

function AttendanceSection({ data }: { data: AccountsOverview["attendance"] }) {
  const t = useTranslations("accounts");
  const tStatus = useTranslations("attendance.status");
  const format = useFormatter();
  const today = Object.entries(data.today) as [keyof typeof data.today, number][];
  const list = (title: string, rows: [string, number][], empty: string) => (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <dl className="flex flex-col gap-1 text-sm">
          {rows.map(([label, n]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-slate-600">{label}</dt>
              <dd className="font-medium text-slate-900 tabular-nums">{format.number(n)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold text-slate-900">{t("attendanceTitle")}</h2>
        <span className="text-sm text-slate-500">
          {t("pendingLeave", { count: data.pendingLeave })}
        </span>
        <Link href="/attendance" className="text-brand-700 ml-auto text-sm hover:underline">
          {t("goAttendance")}
        </Link>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {list(
          t("today"),
          today.map(([s, n]) => [tStatus(s), n]),
          t("noPeople"),
        )}
        {list(
          t("monthTotals"),
          [
            [t("present"), data.month.present],
            [t("late"), data.month.late],
            [t("onLeave"), data.month.onLeave],
            [t("absent"), data.month.absent],
          ],
          "",
        )}
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">{t("absentees")}</h3>
          {data.absentees.length === 0 ? (
            <p className="text-sm text-slate-500">{t("noAbsentees")}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {data.absentees.map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="text-slate-700">
                    {p.name}
                    {p.territory && <span className="text-slate-500"> · {p.territory}</span>}
                  </span>
                  <span className="font-medium text-slate-900">
                    {t("absentDays", { count: p.absent })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
