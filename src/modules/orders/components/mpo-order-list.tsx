"use client";

import { AlertTriangle, CloudOff } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useOutbox } from "@/lib/offline/queue-hooks";
import { useGetOrderQuery, useListOrdersQuery } from "../api";
import { ORDER_STATUSES, type OrderStatus } from "../schema";
import { OrderStatusBadge } from "./order-status-badge";
import { OrderTimeline } from "./order-timeline";

const PAGE_SIZE = 20;

/** Orders still on the phone (queued or refused), then the MPO's orders from the server. */
export function MpoOrderList({ userId }: { userId: string }) {
  const t = useTranslations("orders");
  const format = useFormatter();
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const [status, setStatus] = useState<OrderStatus | undefined>();
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isFetching, isError } = useListOrdersQuery({ mine: true, status, pageSize });
  const queued = useOutbox(userId).filter((r) => r.op.type === "order.create");
  const sent = new Set(data?.items.map((o) => o.clientUuid));
  const local = queued.filter((r) => !sent.has(r.visit));

  return (
    <div className="flex flex-col gap-3">
      {local.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("onPhone")}</h2>
          <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {local.map((r) => (
              <li key={r.opId} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="flex-1 font-medium text-slate-900">{r.label.name}</span>
                  {r.status === "conflict" ? (
                    <Badge tone="danger">
                      <AlertTriangle className="size-3" aria-hidden />
                      {t("refused")}
                    </Badge>
                  ) : (
                    <Badge tone="warning">
                      <CloudOff className="size-3" aria-hidden />
                      {t("queued")}
                    </Badge>
                  )}
                </div>
                <span className="text-xs text-slate-500">
                  {when(r.op.at)}
                  {r.label.place && ` · ${money(r.label.place)}`}
                </span>
                {r.status === "conflict" && (
                  <Link
                    href="/m/sync"
                    className="text-brand-700 text-xs font-medium hover:underline"
                  >
                    {t("seeSync")}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={t("filter")}>
        {[undefined, ...ORDER_STATUSES].map((s) => (
          <button
            key={s ?? "all"}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={
              status === s
                ? "bg-brand-600 h-9 shrink-0 rounded-full px-3 text-sm font-medium text-white"
                : "h-9 shrink-0 rounded-full bg-slate-100 px-3 text-sm text-slate-700"
            }
          >
            {s ? t(`status.${s}`) : t("all")}
          </button>
        ))}
      </div>

      {isError ? (
        <p className="py-6 text-center text-sm text-slate-500">{t("listOffline")}</p>
      ) : !data ? (
        <p className="py-6 text-center text-sm text-slate-500">{t("loading")}</p>
      ) : !data.items.length ? (
        <p className="py-6 text-center text-sm text-slate-500">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {data.items.map((o) => (
            <li key={o.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <span className="flex-1 font-medium text-slate-900">{o.pharmacy.name}</span>
                <OrderStatusBadge status={o.status} />
              </div>
              <span className="text-xs text-slate-500">
                <span className="font-mono">{o.orderNo}</span> · {when(o.orderedAt)}
              </span>
              <span className="text-xs text-slate-600">
                {t("summary", {
                  count: o.items.length,
                  total: money(o.total),
                  depot: o.depot.name,
                })}
              </span>
              <button
                type="button"
                aria-expanded={openId === o.id}
                onClick={() => setOpenId(openId === o.id ? null : o.id)}
                className="text-brand-700 self-start py-1 text-xs font-medium hover:underline"
              >
                {openId === o.id ? t("hideTimeline") : t("timeline")}
              </button>
              {openId === o.id && <Timeline id={o.id} />}
            </li>
          ))}
        </ul>
      )}
      {data && data.total > data.items.length && (
        <Button
          variant="ghost"
          loading={isFetching}
          onClick={() => setPageSize((n) => n + PAGE_SIZE)}
        >
          {t("showMore")}
        </Button>
      )}
    </div>
  );
}

function Timeline({ id }: { id: string }) {
  const t = useTranslations("orders");
  const { data } = useGetOrderQuery(id);
  return data ? (
    <div className="pt-1 pl-1">
      <OrderTimeline events={data.events} />
    </div>
  ) : (
    <p className="text-xs text-slate-500">{t("loading")}</p>
  );
}
