"use client";

import { MapPin, PackageCheck, Phone } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { OrderStatusBadge } from "@/modules/orders/components/order-status-badge";
import {
  useConfirmPortalDeliveryMutation,
  usePortalOrdersQuery,
  usePortalSummaryQuery,
} from "../api";
import { PORTAL_STATUSES, type PortalOrderDto, type PortalStatus } from "../schema";
import { PortalError, useMoney, usePortalError } from "./portal-common";

const PAGE_SIZE = 20;

/** Home of the portal: what is waiting to be delivered, and confirming it. */
export function PortalOrders() {
  const t = useTranslations("portal");
  const tStatus = useTranslations("orders.status");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PortalStatus | "">("DISPATCHED");
  const [q, setQ] = useState("");
  const [delivering, setDelivering] = useState<PortalOrderDto | null>(null);
  const summary = usePortalSummaryQuery(undefined, { refetchOnFocus: true });
  const { data, error } = usePortalOrdersQuery(
    { page, pageSize: PAGE_SIZE, status: status || undefined, q: q.trim() || undefined },
    { refetchOnFocus: true },
  );
  const s = summary.data;
  const failed = summary.error ?? error;
  if (failed) return <PortalError error={failed} />;

  const cards = s
    ? ([
        ["toDeliver", s.toDeliver.value, t("orderCount", { count: s.toDeliver.count })],
        [
          "deliveredThisMonth",
          s.deliveredThisMonth.value,
          t("orderCount", { count: s.deliveredThisMonth.count }),
        ],
        ["dues", s.due.total, t("pharmacyCount", { count: s.due.pharmacies })],
      ] as const)
    : [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={s ? s.distributor.name : tCommon("loading")}
        subtitle={
          s && [t("depot", { name: s.depot.name }), s.depot.phone].filter(Boolean).join(" · ")
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map(([key, value, hint]) => (
          <div key={key} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{t(`cards.${key}`)}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
              {money(value)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{hint}</p>
          </div>
        ))}
      </div>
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
          className="w-64"
        />
        <Select
          aria-label={t("status")}
          value={status}
          placeholder={t("allStatuses")}
          onChange={(e) => {
            setStatus(e.target.value as PortalStatus | "");
            setPage(1);
          }}
          options={PORTAL_STATUSES.map((v) => ({ value: v, label: tStatus(v) }))}
        />
      </div>
      {!data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : !data.items.length ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {status === "DISPATCHED" ? t("nothingToDeliver") : t("noOrders")}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {data.items.map((o) => (
            <li
              key={o.id}
              className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{o.pharmacy.name}</p>
                  <p className="flex items-start gap-1 text-slate-600">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
                    {o.pharmacy.address || "—"}
                  </p>
                </div>
                <OrderStatusBadge status={o.status} />
              </div>
              <ul className="divide-y divide-slate-100 border-y border-slate-100">
                {o.items.map((i) => (
                  <li key={i.productId} className="flex justify-between gap-3 py-1.5">
                    <span>
                      {i.name} × {format.number(i.qty)}
                    </span>
                    <span className="tabular-nums">{money(i.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between font-semibold text-slate-900">
                <span>{t("total")}</span>
                <span className="tabular-nums">{money(o.total)}</span>
              </p>
              <p className="text-xs text-slate-500">
                <span className="font-mono">{o.orderNo}</span>
                {o.dispatchedAt &&
                  ` · ${t("dispatchedAt", {
                    at: format.dateTime(new Date(o.dispatchedAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                  })}`}
                {o.deliveredAt &&
                  ` · ${t("deliveredAt", {
                    at: format.dateTime(new Date(o.deliveredAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                    name: o.receivedBy ?? "—",
                  })}`}
              </p>
              <div className="mt-auto flex flex-wrap gap-2">
                {o.status === "DISPATCHED" && (
                  <Button onClick={() => setDelivering(o)}>
                    <PackageCheck className="size-4" aria-hidden />
                    {t("confirm")}
                  </Button>
                )}
                {o.pharmacy.phone && (
                  <a
                    href={`tel:${o.pharmacy.phone}`}
                    className={buttonClasses({ variant: "secondary" })}
                  >
                    <Phone className="size-4" aria-hidden />
                    {t("call")}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPageChange={setPage} />
      )}
      {delivering && <DeliverDialog order={delivering} onClose={() => setDelivering(null)} />}
    </div>
  );
}

function DeliverDialog({ order, onClose }: { order: PortalOrderDto; onClose: () => void }) {
  const t = useTranslations("portal");
  const tCommon = useTranslations("common");
  const message = usePortalError();
  const money = useMoney();
  const [confirm, { isLoading, error }] = useConfirmPortalDeliveryMutation();
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={t("confirmTitle", { orderNo: order.orderNo })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            loading={isLoading}
            disabled={receivedBy.trim().length < 2}
            onClick={() =>
              void confirm({
                id: order.id,
                receivedBy: receivedBy.trim(),
                note: note.trim() || undefined,
              })
                .unwrap()
                .then(onClose, () => undefined)
            }
          >
            {t("confirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {message(error)}
          </p>
        )}
        <p className="text-slate-600">
          {t("confirmHint", { pharmacy: order.pharmacy.name, total: money(order.total) })}
        </p>
        <Input
          label={t("receivedBy")}
          value={receivedBy}
          maxLength={120}
          required
          onChange={(e) => setReceivedBy(e.target.value)}
        />
        <Input
          label={t("note")}
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </Modal>
  );
}
