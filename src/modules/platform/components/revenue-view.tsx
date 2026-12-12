"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate } from "@/lib/dates";
import { SUBSCRIPTION_STATES } from "@/modules/billing/plans";
import { useMarkRefundedMutation, useRevenueSummaryQuery } from "../api";
import type { RevenueSummary } from "../schema";
import { ErrorNote, Stat, useMoney } from "./common";

type Month = RevenueSummary["months"][number];
type PlanRow = RevenueSummary["plans"][number];
type Refund = RevenueSummary["refunds"][number];

export function RevenueView() {
  const t = useTranslations("platform.revenue");
  const tState = useTranslations("billing.state");
  const format = useFormatter();
  const money = useMoney();
  const { data, error } = useRevenueSummaryQuery();
  const [refunding, setRefunding] = useState<Refund | null>(null);
  const top = Math.max(1, ...(data?.months ?? []).map((m) => Number(m.total)));

  const monthColumns: Column<Month>[] = [
    {
      key: "month",
      header: t("month"),
      cell: (m) =>
        format.dateTime(dayToDate(`${m.month}-01`), {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
    },
    {
      key: "bar",
      header: <span className="sr-only">{t("share")}</span>,
      className: "w-1/2",
      cell: (m) => (
        <div
          aria-hidden
          className="bg-brand-600 h-2 rounded-full"
          style={{ width: `${(Number(m.total) / top) * 100}%` }}
        />
      ),
    },
    {
      key: "payments",
      header: t("payments"),
      align: "right",
      cell: (m) => format.number(m.payments),
    },
    { key: "total", header: t("total"), align: "right", cell: (m) => money(m.total) },
  ];
  const planColumns: Column<PlanRow>[] = [
    { key: "name", header: t("plan"), cell: (p) => p.name },
    {
      key: "companies",
      header: t("companies"),
      align: "right",
      cell: (p) => format.number(p.companies),
    },
    { key: "paying", header: t("paying"), align: "right", cell: (p) => format.number(p.paying) },
    {
      key: "recurring",
      header: t("recurring"),
      align: "right",
      cell: (p) => money(p.recurring),
    },
  ];
  const refundColumns: Column<Refund>[] = [
    { key: "tenant", header: t("company"), cell: (r) => r.tenant },
    { key: "invoice", header: t("invoice"), cell: (r) => r.invoice },
    { key: "amount", header: t("total"), align: "right", cell: (r) => money(r.amount) },
    {
      key: "reference",
      header: t("reference"),
      cell: (r) => <span className="font-mono text-xs">{r.reference}</span>,
    },
    {
      key: "done",
      header: <span className="sr-only">{t("markRefunded")}</span>,
      align: "right",
      cell: (r) => (
        <Button size="sm" variant="secondary" onClick={() => setRefunding(r)}>
          {t("markRefunded")}
        </Button>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ErrorNote error={error} />
      {data && (
        <dl className="grid gap-4 sm:grid-cols-3">
          <Stat
            label={t("thisMonth")}
            value={money(data.months[0]?.total ?? "0")}
            note={t("paymentCount", { count: data.months[0]?.payments ?? 0 })}
          />
          <Stat label={t("recurringNow")} value={money(data.recurring)} note={t("recurringHint")} />
          <Stat label={t("year")} value={money(data.total12)} />
        </dl>
      )}
      {data && data.refunds.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("refundsTitle")}</h2>
          <p className="text-sm text-slate-600">{t("refundsHint")}</p>
          <Table
            columns={refundColumns}
            rows={data.refunds}
            getRowKey={(r) => r.id}
            caption={t("refundsTitle")}
          />
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("plansTitle")}</h2>
        {data && (
          <p className="text-sm text-slate-600">
            {SUBSCRIPTION_STATES.map((s) =>
              t("stateCount", { state: tState(s), count: data.states[s] }),
            ).join(" · ")}
          </p>
        )}
        <Table
          columns={planColumns}
          rows={data?.plans ?? []}
          getRowKey={(p) => p.name}
          loading={!data && !error}
          caption={t("plansTitle")}
        />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("monthsTitle")}</h2>
        <Table
          columns={monthColumns}
          rows={data?.months ?? []}
          getRowKey={(m) => m.month}
          loading={!data && !error}
          caption={t("monthsTitle")}
        />
      </section>
      {refunding && <RefundDialog refund={refunding} onClose={() => setRefunding(null)} />}
    </div>
  );
}

function RefundDialog({ refund, onClose }: { refund: Refund; onClose: () => void }) {
  const t = useTranslations("platform.revenue");
  const tCommon = useTranslations("common");
  const money = useMoney();
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [mark, { isLoading, error }] = useMarkRefundedMutation();
  const submit = async () => {
    if (note.trim().length < 3) return setInvalid(true);
    const res = await mark({ id: refund.id, note: note.trim() });
    if (!("error" in res)) onClose();
  };
  return (
    <Modal
      open
      title={t("markRefunded")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button loading={isLoading} onClick={() => void submit()}>
            {t("markRefunded")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-700">
          {t("refundHelp", { amount: money(refund.amount), name: refund.tenant })}
        </p>
        <ErrorNote error={error} />
        <Input
          label={t("refundNote")}
          maxLength={300}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setInvalid(false);
          }}
          error={invalid ? t("refundNoteInvalid") : undefined}
        />
      </div>
    </Modal>
  );
}
