"use client";

import { Check, PackageCheck, Truck, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate } from "@/lib/dates";
import { apiErrorReason, isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useApproveOrderMutation,
  useDeliverOrderMutation,
  useDispatchOrderMutation,
  useGetOrderQuery,
  useListOrdersQuery,
  usePreviewDispatchQuery,
  useRejectOrderMutation,
} from "../api";
import { canDo } from "../rules";
import { ORDER_STATUSES, type OrderDto, type OrderStatus } from "../schema";
import { OrderStatusBadge } from "./order-status-badge";
import { OrderTimeline } from "./order-timeline";
import { ExportMenu } from "@/modules/exports/components/export-menu";

const PAGE_SIZE = 20;
const REASONS = [
  "over_credit_limit",
  "wrong_status",
  "insufficient_stock",
  "not_your_depot",
  "bad_distributor",
] as const;

export type OrderPerms = {
  approve: boolean;
  dispatch: boolean;
  deliver: boolean;
  /** pharmacy:credit: may approve over the credit limit. */
  credit: boolean;
};

function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

function useFailure() {
  const t = useTranslations("ordersPage");
  const generic = useApiErrorMessage();
  const money = useMoney();
  return (err: unknown) => {
    if (!err) return null;
    const known = REASONS.find((r) => r === apiErrorReason(err));
    if (!known) return generic(err);
    const details = isApiQueryError(err)
      ? ((err.data as { details?: { available?: string } }).details ?? {})
      : {};
    return t(`errors.${known}`, { available: money(details.available ?? "0") });
  };
}

/** Orders routed to the user's depot (or scope), with approval, dispatch and delivery. */
export function OrdersView({ perms }: { perms: OrderPerms }) {
  const t = useTranslations("ordersPage");
  const tStatus = useTranslations("orders.status");
  const format = useFormatter();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isFetching } = useListOrdersQuery({
    page,
    pageSize: PAGE_SIZE,
    status: status || undefined,
    q: q.trim() || undefined,
  });
  const columns: Column<OrderDto>[] = [
    {
      key: "no",
      header: "#",
      cell: (o) => <span className="font-mono text-xs">{o.orderNo}</span>,
    },
    {
      key: "pharmacy",
      header: t("pharmacy"),
      cell: (o) => (
        <span className="flex flex-col">
          <span className="font-medium text-slate-900">{o.pharmacy.name}</span>
          <span className="text-xs text-slate-500">{o.pharmacy.address}</span>
        </span>
      ),
    },
    { key: "mpo", header: t("mpo"), cell: (o) => o.mpo.name },
    { key: "depot", header: t("depot"), cell: (o) => o.depot.name },
    {
      key: "at",
      header: t("orderedAt"),
      cell: (o) =>
        format.dateTime(new Date(o.orderedAt), { dateStyle: "medium", timeStyle: "short" }),
    },
    { key: "total", header: t("total"), align: "right", cell: (o) => money(o.total) },
    { key: "status", header: t("statusCol"), cell: (o) => <OrderStatusBadge status={o.status} /> },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <ExportMenu
            exportKey="orders"
            params={{ status: status || undefined, q: q.trim() || undefined }}
          />
        }
      />
      <div className="flex flex-wrap gap-3">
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
          aria-label={t("statusCol")}
          value={status}
          placeholder={t("all")}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus | "");
            setPage(1);
          }}
          options={ORDER_STATUSES.map((s) => ({ value: s, label: tStatus(s) }))}
        />
      </div>
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(o) => o.id}
        loading={isFetching && !data}
        caption={t("title")}
        emptyMessage={t("empty")}
        onRowClick={(o) => setOpenId(o.id)}
      />
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />
      {openId && <OrderDetail id={openId} perms={perms} onClose={() => setOpenId(null)} />}
    </div>
  );
}

type Dialog = "approve" | "reject" | "dispatch" | "deliver" | null;

function OrderDetail({
  id,
  perms,
  onClose,
}: {
  id: string;
  perms: OrderPerms;
  onClose: () => void;
}) {
  const t = useTranslations("ordersPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const money = useMoney();
  const { data: o } = useGetOrderQuery(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  const over = o ? Number(o.total) > Number(o.credit.available) : false;

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={o ? t("detailTitle", { orderNo: o.orderNo }) : tCommon("loading")}
      footer={
        o && (
          <div className="flex flex-wrap justify-end gap-2">
            {perms.approve && canDo("reject", o.status) && (
              <Button variant="ghost" onClick={() => setDialog("reject")}>
                <X className="size-4" aria-hidden />
                {t("reject")}
              </Button>
            )}
            {perms.approve && canDo("approve", o.status) && (
              <Button onClick={() => setDialog("approve")}>
                <Check className="size-4" aria-hidden />
                {t("approve")}
              </Button>
            )}
            {perms.dispatch && canDo("dispatch", o.status) && (
              <Button onClick={() => setDialog("dispatch")}>
                <Truck className="size-4" aria-hidden />
                {t("dispatch")}
              </Button>
            )}
            {perms.deliver && canDo("deliver", o.status) && (
              <Button onClick={() => setDialog("deliver")}>
                <PackageCheck className="size-4" aria-hidden />
                {t("deliver")}
              </Button>
            )}
          </div>
        )
      }
    >
      {!o ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : (
        <div className="flex flex-col gap-5 text-sm">
          <div className="flex flex-wrap items-start gap-3">
            <div className="flex-1">
              <p className="font-semibold text-slate-900">{o.pharmacy.name}</p>
              <p className="text-slate-600">{o.pharmacy.address}</p>
              <p className="text-xs text-slate-500">
                {t("mpo")}: {o.mpo.name} · {t("depot")}: {o.depot.name}
                {o.distributor && ` · ${t("deliveredBy")}: ${o.distributor.name}`}
              </p>
            </div>
            <OrderStatusBadge status={o.status} />
          </div>

          <table className="w-full text-left">
            <caption className="sr-only">{t("items")}</caption>
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">{t("items")}</th>
                <th className="py-1 text-right font-medium">{t("qty")}</th>
                <th className="py-1 text-right font-medium">{t("unitPrice")}</th>
                <th className="py-1 text-right font-medium">{t("lineTotal")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {o.items.map((i) => (
                <tr key={i.productId}>
                  <td className="py-1.5">
                    {i.name} <span className="font-mono text-xs text-slate-500">{i.code}</span>
                  </td>
                  <td className="py-1.5 text-right">
                    <Num value={i.qty} />
                  </td>
                  <td className="py-1.5 text-right">{money(i.unitPrice)}</td>
                  <td className="py-1.5 text-right">{money(i.lineTotal)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-1.5" colSpan={3}>
                  {t("total")}
                </td>
                <td className="py-1.5 text-right">{money(o.total)}</td>
              </tr>
            </tbody>
          </table>
          {o.note && (
            <p className="text-slate-700">
              {t("note")}: “{o.note}”
            </p>
          )}
          {o.receivedBy && (
            <p className="text-slate-700">
              {t("receivedBy")}: {o.receivedBy}
            </p>
          )}

          {canDo("approve", o.status) && (
            <section className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
              <h3 className="font-semibold text-slate-900">{t("creditTitle")}</h3>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ["creditLimit", o.credit.creditLimit],
                    ["due", o.credit.dueAmount],
                    ["openApproved", o.credit.openApproved],
                    ["available", o.credit.available],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{t(k)}</dt>
                    <dd className="font-semibold text-slate-900">{money(v)}</dd>
                  </div>
                ))}
              </dl>
              {over && <p className="text-amber-800">{t("overLimit")}</p>}
            </section>
          )}

          {o.allocations.length > 0 && (
            <section className="flex flex-col gap-1">
              <h3 className="font-semibold text-slate-900">{t("shipped")}</h3>
              <ul className="flex flex-col gap-0.5">
                {o.allocations.map((a, i) => (
                  <li key={i}>
                    {a.productName} × <Num value={a.qty} /> ·{" "}
                    <span className="text-slate-500">
                      {t("batch", { batchNo: a.batchNo, expiry: day(a.expiry) })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="font-semibold text-slate-900">{t("timeline")}</h3>
            <OrderTimeline events={o.events} />
          </section>
        </div>
      )}
      {o && dialog === "approve" && (
        <ApproveDialog id={o.id} over={over} perms={perms} onClose={() => setDialog(null)} />
      )}
      {o && dialog === "reject" && <RejectDialog id={o.id} onClose={() => setDialog(null)} />}
      {o && dialog === "dispatch" && (
        <DispatchDialog id={o.id} orderNo={o.orderNo} onClose={() => setDialog(null)} />
      )}
      {o && dialog === "deliver" && (
        <DeliverDialog id={o.id} orderNo={o.orderNo} onClose={() => setDialog(null)} />
      )}
    </Modal>
  );
}

function ActionModal(props: {
  title: string;
  submit: string;
  loading: boolean;
  disabled?: boolean;
  error: unknown;
  danger?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const tCommon = useTranslations("common");
  const failure = useFailure();
  return (
    <Modal
      open
      size="sm"
      onClose={props.onClose}
      title={props.title}
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            variant={props.danger ? "danger" : "primary"}
            loading={props.loading}
            disabled={props.disabled}
            onClick={props.onSubmit}
          >
            {props.submit}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {props.error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {failure(props.error)}
          </p>
        ) : null}
        {props.children}
      </div>
    </Modal>
  );
}

function ApproveDialog(props: {
  id: string;
  over: boolean;
  perms: OrderPerms;
  onClose: () => void;
}) {
  const t = useTranslations("ordersPage");
  const [approve, state] = useApproveOrderMutation();
  const [note, setNote] = useState("");
  const override = props.over && props.perms.credit;
  return (
    <ActionModal
      title={override ? t("approveOverride") : t("approve")}
      submit={override ? t("approveOverride") : t("approve")}
      loading={state.isLoading}
      error={state.error}
      onClose={props.onClose}
      onSubmit={() =>
        void approve({ id: props.id, note: note.trim() || undefined, overrideCredit: override })
          .unwrap()
          .then(props.onClose, () => undefined)
      }
    >
      {props.over && <p className="text-amber-800">{t("overLimit")}</p>}
      <Input
        label={t("approveNote")}
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
    </ActionModal>
  );
}

function RejectDialog(props: { id: string; onClose: () => void }) {
  const t = useTranslations("ordersPage");
  const [reject, state] = useRejectOrderMutation();
  const [reason, setReason] = useState("");
  return (
    <ActionModal
      title={t("reject")}
      submit={t("reject")}
      danger
      loading={state.isLoading}
      disabled={reason.trim().length < 3}
      error={state.error}
      onClose={props.onClose}
      onSubmit={() =>
        void reject({ id: props.id, reason: reason.trim() })
          .unwrap()
          .then(props.onClose, () => undefined)
      }
    >
      <Input
        label={t("rejectReason")}
        value={reason}
        maxLength={300}
        required
        onChange={(e) => setReason(e.target.value)}
      />
    </ActionModal>
  );
}

function DispatchDialog(props: { id: string; orderNo: string; onClose: () => void }) {
  const t = useTranslations("ordersPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { data: preview } = usePreviewDispatchQuery(props.id);
  const [dispatch, state] = useDispatchOrderMutation();
  const [note, setNote] = useState("");
  const [distributorId, setDistributorId] = useState("");
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <ActionModal
      title={t("dispatchTitle", { orderNo: props.orderNo })}
      submit={t("dispatch")}
      loading={state.isLoading}
      disabled={!preview?.ok}
      error={state.error}
      onClose={props.onClose}
      onSubmit={() =>
        void dispatch({
          id: props.id,
          note: note.trim() || undefined,
          distributorId: distributorId || undefined,
        })
          .unwrap()
          .then(props.onClose, () => undefined)
      }
    >
      <p className="text-slate-600">{t("dispatchHint")}</p>
      {!preview ? (
        <p className="text-slate-500">{tCommon("loading")}</p>
      ) : preview.ok ? (
        <ul className="flex flex-col gap-0.5">
          {preview.picks.map((p, i) => (
            <li key={i}>
              {p.productName} × <Num value={p.qty} /> ·{" "}
              <span className="text-slate-500">
                {t("batch", { batchNo: p.batchNo, expiry: day(p.expiry) })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ul
          role="alert"
          className="flex flex-col gap-1 rounded-md bg-red-50 px-3 py-2 text-red-700"
        >
          {preview.short.map((s) => (
            <li key={s.productId}>
              {t("short", { name: s.productName, need: s.need, have: s.have })}
            </li>
          ))}
        </ul>
      )}
      {!!preview?.distributors.length && (
        <Select
          label={t("deliveredBy")}
          value={distributorId}
          onChange={(e) => setDistributorId(e.target.value)}
          placeholder={t("byDepot")}
          options={preview.distributors.map((d) => ({
            value: d.id,
            label: `${d.code} · ${d.name}`,
          }))}
        />
      )}
      <Input
        label={t("dispatchNote")}
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
    </ActionModal>
  );
}

function DeliverDialog(props: { id: string; orderNo: string; onClose: () => void }) {
  const t = useTranslations("ordersPage");
  const [deliver, state] = useDeliverOrderMutation();
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  return (
    <ActionModal
      title={t("deliverTitle", { orderNo: props.orderNo })}
      submit={t("deliver")}
      loading={state.isLoading}
      disabled={receivedBy.trim().length < 2}
      error={state.error}
      onClose={props.onClose}
      onSubmit={() =>
        void deliver({
          id: props.id,
          receivedBy: receivedBy.trim(),
          note: note.trim() || undefined,
        })
          .unwrap()
          .then(props.onClose, () => undefined)
      }
    >
      <p className="text-slate-600">{t("deliverHint")}</p>
      <Input
        label={t("receivedBy")}
        value={receivedBy}
        maxLength={120}
        required
        onChange={(e) => setReceivedBy(e.target.value)}
      />
      <Input
        label={t("approveNote")}
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
    </ActionModal>
  );
}
