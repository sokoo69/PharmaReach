"use client";

import { Banknote } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useGetStatementQuery, useListOutstandingQuery, useRecordPaymentMutation } from "../api";
import {
  PAYMENT_METHODS,
  paymentInputSchema,
  type OutstandingRow,
  type PaymentMethod,
} from "../schema";

const PAGE_SIZE = 25;
type Filter = "due" | "over" | "all";

function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

/** Outstanding per pharmacy, statement, and payment entry. */
export function DuesView({ canCollect }: { canCollect: boolean }) {
  const t = useTranslations("dues");
  const format = useFormatter();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>("due");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isFetching } = useListOutstandingQuery({
    page,
    pageSize: PAGE_SIZE,
    filter,
    q: q.trim() || undefined,
  });
  const columns: Column<OutstandingRow>[] = [
    {
      key: "name",
      header: t("pharmacy"),
      cell: (p) => (
        <span className="flex flex-col">
          <span className="font-medium text-slate-900">{p.name}</span>
          <span className="text-xs text-slate-500">
            {p.territory.code} · {p.address}
          </span>
        </span>
      ),
    },
    { key: "limit", header: t("creditLimit"), align: "right", cell: (p) => money(p.creditLimit) },
    {
      key: "due",
      header: t("due"),
      align: "right",
      cell: (p) => (
        <span className="inline-flex items-center gap-2">
          {p.overLimit && <Badge tone="danger">{t("overLimit")}</Badge>}
          <span className="font-semibold">{money(p.dueAmount)}</span>
        </span>
      ),
    },
    { key: "open", header: t("openOrders"), align: "right", cell: (p) => money(p.openOrders) },
    {
      key: "last",
      header: t("lastPayment"),
      cell: (p) =>
        p.lastPayment
          ? `${money(p.lastPayment.amount)} · ${format.dateTime(dayToDate(p.lastPayment.on), { dateStyle: "medium", timeZone: "UTC" })}`
          : "—",
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="w-72"
        />
        <Select
          aria-label={t("filter")}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as Filter);
            setPage(1);
          }}
          options={(["due", "over", "all"] as const).map((f) => ({
            value: f,
            label: t(`filters.${f}`),
          }))}
        />
        {data && (
          <p className="ml-auto text-sm text-slate-700">
            {t("totalDue", { count: data.total, amount: money(data.totalDue) })}
          </p>
        )}
      </div>
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(p) => p.id}
        loading={isFetching && !data}
        caption={t("title")}
        emptyMessage={t("empty")}
        onRowClick={(p) => setOpenId(p.id)}
      />
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />
      {openId && (
        <Statement pharmacyId={openId} canCollect={canCollect} onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}

function Statement(props: { pharmacyId: string; canCollect: boolean; onClose: () => void }) {
  const t = useTranslations("dues");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const money = useMoney();
  const { data } = useGetStatementQuery(props.pharmacyId);
  const [paying, setPaying] = useState(false);
  const p = data?.pharmacy;
  return (
    <Modal
      open
      size="lg"
      onClose={props.onClose}
      title={p ? p.name : tCommon("loading")}
      footer={
        props.canCollect &&
        p && (
          <Button onClick={() => setPaying(true)}>
            <Banknote className="size-4" aria-hidden />
            {t("recordPayment")}
          </Button>
        )
      }
    >
      {!data || !p ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-4">
            {(
              [
                ["creditLimit", p.creditLimit],
                ["due", p.dueAmount],
                ["openOrders", p.openOrders],
                ["available", p.available],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-slate-500">{t(k)}</dt>
                <dd
                  className={
                    k === "available" && Number(v) < 0
                      ? "font-semibold text-red-700"
                      : "font-semibold text-slate-900"
                  }
                >
                  {money(v)}
                </dd>
              </div>
            ))}
          </dl>
          <h3 className="font-semibold text-slate-900">{t("statement")}</h3>
          {!data.entries.length ? (
            <p className="text-slate-500">{t("noEntries")}</p>
          ) : (
            <table className="w-full text-left">
              <caption className="sr-only">{t("statement")}</caption>
              <thead className="text-xs text-slate-500">
                <tr>
                  <th className="py-1 font-medium">{t("date")}</th>
                  <th className="py-1 font-medium">{t("entry")}</th>
                  <th className="py-1 text-right font-medium">{t("amount")}</th>
                  <th className="py-1 text-right font-medium">{t("balance")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.entries.map((e) => (
                  <tr key={`${e.kind}-${e.id}`}>
                    <td className="py-1.5 whitespace-nowrap">
                      {format.dateTime(new Date(e.at), { dateStyle: "medium" })}
                    </td>
                    <td className="py-1.5">
                      {t(`kinds.${e.kind}`)} <span className="text-xs text-slate-500">{e.ref}</span>
                    </td>
                    <td
                      className={
                        e.kind === "DELIVERY"
                          ? "py-1.5 text-right"
                          : "text-brand-700 py-1.5 text-right"
                      }
                    >
                      {e.kind === "DELIVERY" ? "+" : "−"}
                      {money(e.amount)}
                    </td>
                    <td className="py-1.5 text-right font-medium">{money(e.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {paying && p && (
        <PaymentDialog
          pharmacyId={p.id}
          name={p.name}
          due={p.dueAmount}
          onClose={() => setPaying(false)}
        />
      )}
    </Modal>
  );
}

function PaymentDialog(props: {
  pharmacyId: string;
  name: string;
  due: string;
  onClose: () => void;
}) {
  const t = useTranslations("dues");
  const tCommon = useTranslations("common");
  const generic = useApiErrorMessage();
  const money = useMoney();
  const [record, state] = useRecordPaymentMutation();
  const [form, setForm] = useState({
    amount: "",
    method: "CASH" as PaymentMethod,
    reference: "",
    note: "",
    receivedOn: dhakaDate(new Date()),
  });
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const input = { pharmacyId: props.pharmacyId, ...form };
  const advance = Number(form.amount) > Number(props.due);

  async function submit() {
    const parsed = paymentInputSchema.safeParse(input);
    if (!parsed.success) {
      setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
      return;
    }
    setInvalid(new Set());
    const ok = await record(input)
      .unwrap()
      .then(
        () => true,
        () => false,
      );
    if (ok) props.onClose();
  }
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  return (
    <Modal
      open
      size="sm"
      onClose={props.onClose}
      title={t("paymentTitle", { name: props.name })}
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose}>
            {tCommon("cancel")}
          </Button>
          <Button loading={state.isLoading} onClick={() => void submit()}>
            {t("save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {state.error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {apiErrorReason(state.error) === "bad_payment_date"
              ? t("badDate")
              : generic(state.error)}
          </p>
        ) : null}
        <p className="text-slate-600">{t("currentDue", { due: money(props.due) })}</p>
        <Input
          label={t("amount")}
          inputMode="decimal"
          value={form.amount}
          onChange={(e) => set({ amount: e.target.value })}
          error={invalid.has("amount") ? t("badAmount") : undefined}
          hint={advance ? t("advance") : undefined}
        />
        <Select
          label={t("method")}
          value={form.method}
          onChange={(e) => set({ method: e.target.value as PaymentMethod })}
          options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`methods.${m}`) }))}
        />
        <Input
          label={t("reference")}
          value={form.reference}
          maxLength={60}
          onChange={(e) => set({ reference: e.target.value })}
        />
        <Input
          type="date"
          label={t("receivedOn")}
          value={form.receivedOn}
          max={dhakaDate(new Date())}
          onChange={(e) => set({ receivedOn: e.target.value })}
          error={invalid.has("receivedOn") ? t("badDate") : undefined}
        />
        <Input
          label={t("note")}
          value={form.note}
          maxLength={300}
          onChange={(e) => set({ note: e.target.value })}
        />
      </div>
    </Modal>
  );
}
