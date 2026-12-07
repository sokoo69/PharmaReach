"use client";

import { Download, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, type Column } from "@/components/ui/table";
import { dhakaDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useGetExpenseSummaryQuery, useReimburseExpensesMutation } from "../api";
import type { SummaryRow } from "../schema";
import { useMoney } from "./expense-parts";

const REASONS = ["nothing_to_reimburse", "own_request", "future_day"] as const;

/** Month totals per MPO; Accounts marks an MPO's approved claims as paid. */
export function ExpenseSummaryView(props: { canReimburse: boolean; canExport: boolean }) {
  const t = useTranslations("expenses.summary");
  const money = useMoney();
  const [month, setMonth] = useState(() => dhakaDate(new Date()).slice(0, 7));
  const [paying, setPaying] = useState<SummaryRow | null>(null);
  const { data, isFetching } = useGetExpenseSummaryQuery(month);

  const columns: Column<SummaryRow>[] = [
    {
      key: "mpo",
      header: t("mpo"),
      cell: (r) => <span className="font-medium text-slate-900">{r.mpo.name}</span>,
    },
    { key: "territory", header: t("territory"), cell: (r) => r.territory ?? "—" },
    { key: "days", header: t("days"), align: "right", cell: (r) => r.days },
    { key: "km", header: t("km"), align: "right", cell: (r) => r.km },
    { key: "da", header: t("da"), align: "right", cell: (r) => money(r.da) },
    { key: "ta", header: t("ta"), align: "right", cell: (r) => money(r.ta) },
    {
      key: "total",
      header: t("total"),
      align: "right",
      cell: (r) => <span className="font-medium">{money(r.total)}</span>,
    },
    { key: "pending", header: t("pending"), align: "right", cell: (r) => money(r.pending) },
    {
      key: "payable",
      header: t("payable"),
      align: "right",
      cell: (r) => (
        <span className={Number(r.payable) > 0 ? "font-semibold text-amber-800" : undefined}>
          {money(r.payable)}
        </span>
      ),
    },
    {
      key: "reimbursed",
      header: t("reimbursed"),
      align: "right",
      cell: (r) => money(r.reimbursed),
    },
    { key: "rejected", header: t("rejected"), align: "right", cell: (r) => r.counts.REJECTED },
    ...(props.canReimburse
      ? [
          {
            key: "pay",
            header: <span className="sr-only">{t("reimburse")}</span>,
            cell: (r: SummaryRow) =>
              Number(r.payable) > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => setPaying(r)}>
                  <Wallet className="size-4" aria-hidden />
                  {t("reimburse")}
                </Button>
              ) : null,
          },
        ]
      : []),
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
        {props.canExport && (
          <a
            href={`/api/v1/expenses/summary?month=${month}&format=csv`}
            className="text-brand-700 inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium hover:underline"
          >
            <Download className="size-4" aria-hidden />
            {t("exportCsv")}
          </a>
        )}
        {data && (
          <dl className="ml-auto flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {(["total", "pending", "payable", "reimbursed"] as const).map((k) => (
              <div key={k} className="flex gap-1.5">
                <dt className="text-slate-600">{t(k)}</dt>
                <dd className="font-medium tabular-nums">{money(data.totals[k])}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <Table
        columns={columns}
        rows={data?.rows ?? []}
        getRowKey={(r) => r.mpo.id}
        loading={isFetching && !data}
        caption={t("caption")}
        emptyMessage={t("empty")}
      />
      {paying && <ReimburseModal row={paying} month={month} onClose={() => setPaying(null)} />}
    </div>
  );
}

function ReimburseModal(props: { row: SummaryRow; month: string; onClose: () => void }) {
  const t = useTranslations("expenses.summary");
  const tCommon = useTranslations("common");
  const money = useMoney();
  const generic = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const [refError, setRefError] = useState(false);
  const [reimburse, { isLoading, error }] = useReimburseExpensesMutation();
  const known = REASONS.find((r) => r === apiErrorReason(error));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reference.trim().length < 2) {
      setRefError(true);
      return;
    }
    const res = await reimburse({
      mpoId: props.row.mpo.id,
      month: props.month,
      paidOn,
      reference: reference.trim(),
    });
    if ("data" in res) props.onClose();
  };

  return (
    <Modal
      open
      title={t("reimburseTitle", { name: props.row.mpo.name })}
      onClose={props.onClose}
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="reimburse-form" loading={isLoading}>
            {t("markPaid")}
          </Button>
        </>
      }
    >
      <form id="reimburse-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <p className="text-sm text-slate-700">
          {t("reimburseBody", {
            count: props.row.counts.APPROVED,
            total: money(props.row.payable),
          })}
        </p>
        {error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {known ? t(`errors.${known}`) : generic(error)}
          </p>
        ) : null}
        <Input
          type="date"
          label={t("paidOn")}
          value={paidOn}
          max={today}
          onChange={(e) => e.target.value && setPaidOn(e.target.value)}
        />
        <Input
          label={t("reference")}
          hint={t("referenceHint")}
          value={reference}
          maxLength={100}
          onChange={(e) => {
            setReference(e.target.value);
            setRefError(false);
          }}
          error={refError ? t("referenceRequired") : undefined}
        />
      </form>
    </Modal>
  );
}
