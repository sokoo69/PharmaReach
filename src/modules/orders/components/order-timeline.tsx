"use client";

import { useFormatter } from "next-intl";
import type { OrderDetailDto } from "../schema";
import { OrderStatusBadge } from "./order-status-badge";

/** Status changes, oldest first, with who and when. */
export function OrderTimeline({ events }: { events: OrderDetailDto["events"] }) {
  const format = useFormatter();
  return (
    <ol className="flex flex-col gap-3 border-l border-slate-200 pl-4">
      {events.map((e, i) => (
        <li key={i} className="relative flex flex-col gap-0.5 text-sm">
          <span
            className="bg-brand-600 absolute top-1.5 -left-[21px] size-2.5 rounded-full"
            aria-hidden
          />
          <span className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={e.status} />
            <span className="text-xs text-slate-500">
              {e.actor} ·{" "}
              {format.dateTime(new Date(e.at), { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </span>
          {e.note && <span className="text-slate-700">“{e.note}”</span>}
        </li>
      ))}
    </ol>
  );
}
