"use client";

import { Check, ChevronRight, Stethoscope, Store } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Num } from "@/components/ui/num";
import { dhakaDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useOfflineToday } from "@/lib/offline/hooks";
import type { DayRoute, OfflineDayPlan } from "../schema";

type Item = OfflineDayPlan["items"][number];
type Line = { item: Item; visited: boolean; stop: DayRoute["stops"][number] | null };

const km = (meters: number) => Math.round(meters / 100) / 10;

/** The day's visits in route order: made, still to make, then those without a place. */
function linesOf(items: readonly Item[], route: DayRoute | undefined, best: boolean): Line[] {
  const stopOf = new Map(route?.stops.map((s) => [s.id, s]));
  const visited = new Set(route?.visited);
  const order = route && [...route.visited, ...route.stops.map((s) => s.id), ...route.unplaced];
  const rank = new Map(order?.map((id, i) => [id, i]));
  const sorted = best
    ? [...items].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
    : items;
  return sorted.map((item) => ({
    item,
    visited: visited.has(item.id),
    stop: stopOf.get(item.id) ?? null,
  }));
}

/**
 * Today's planned calls from IndexedDB, so it works offline, in the shortest order. `limit` shortens
 * it for Home; the full list can also show the order they were planned in.
 */
export function TodayPlan({ limit }: { limit?: number }) {
  const t = useTranslations("mpo");
  const tPlans = useTranslations("tourPlans");
  const dates = useDates();
  const [best, setBest] = useState(true);
  const { data: plan, loading } = useOfflineToday();
  const today = dhakaDate(new Date());
  const stale = plan && plan.date !== today;
  const items = plan && !stale ? plan.items : [];
  const route = plan && !stale ? plan.route : undefined;
  const lines = linesOf(items, route, best);
  const shown = limit ? lines.slice(0, limit) : lines;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("todayTitle")}</h2>
        {plan?.planStatus && !stale && (
          <Badge tone={plan.planStatus === "APPROVED" ? "brand" : "warning"}>
            {tPlans(`status.${plan.planStatus}`)}
          </Badge>
        )}
      </div>
      <p className="text-sm text-slate-500">{dates.dayMonth(today)}</p>
      {!limit && route && route.stops.length > 1 && (
        <RouteSummary route={route} best={best} onChange={setBest} />
      )}
      {loading ? null : stale ? (
        <p className="text-sm text-amber-700">{t("todayStale")}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">{plan ? t("todayEmpty") : t("todayUnknown")}</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {shown.map((line, i) => (
            <PlanLine
              key={line.item.id}
              line={line}
              position={i + 1}
              details={!limit && Boolean(route)}
              // Legs are measured along the best route only.
              leg={best}
            />
          ))}
        </ol>
      )}
      {limit && items.length > limit && (
        <Link
          href="/m/plan"
          className="text-brand-700 flex items-center gap-1 self-start text-sm font-medium"
        >
          {t("seeAll", { count: items.length })}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </section>
  );
}

function RouteSummary({
  route,
  best,
  onChange,
}: {
  route: DayRoute;
  best: boolean;
  onChange: (best: boolean) => void;
}) {
  const t = useTranslations("mpo.route");
  const saved = km(route.plannedMeters - route.meters);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div
        role="group"
        aria-label={t("routeOrder")}
        className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1"
      >
        {[true, false].map((b) => (
          <button
            key={String(b)}
            type="button"
            aria-pressed={best === b}
            onClick={() => onChange(b)}
            className={
              best === b
                ? "text-brand-700 min-h-11 rounded bg-white font-medium shadow-sm"
                : "min-h-11 rounded text-slate-600"
            }
          >
            {t(b ? "bestRoute" : "asPlanned")}
          </button>
        ))}
      </div>
      <p className="text-slate-700">
        {best && saved > 0
          ? t("routeSaves", { km: km(route.meters), saved })
          : t("routeLength", { km: km(best ? route.meters : route.plannedMeters) })}
      </p>
      {best && (
        <p className="text-xs text-slate-500">
          {route.fromLastCheckIn && `${t("fromLastCheckIn")} `}
          {t("checkTimes")}
        </p>
      )}
    </div>
  );
}

function PlanLine({
  line: { item, visited, stop },
  position,
  details,
  leg,
}: {
  line: Line;
  position: number;
  details: boolean;
  leg: boolean;
}) {
  const t = useTranslations("mpo.route");
  const format = useFormatter();
  const Icon = item.kind === "DOCTOR" ? Stethoscope : Store;
  const time = (hhmm: string) =>
    format.dateTime(new Date(`2000-01-01T${hhmm}:00Z`), {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    });
  const place = stop?.place;
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <span className="flex w-5 justify-center text-xs font-semibold text-slate-400">
        {visited ? (
          <Check className="text-brand-600 size-4" aria-label={t("visited")} />
        ) : (
          <Num value={position} />
        )}
      </span>
      <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {item.doctorClass && <Badge>{item.doctorClass}</Badge>}
          <span
            className={visited ? "truncate text-slate-500" : "truncate font-medium text-slate-900"}
          >
            {item.name}
          </span>
        </div>
        <span className="block truncate text-xs text-slate-500">{item.detail}</span>
        {details && !visited && (
          <span className="block text-xs text-slate-600">
            {!place ? (
              t("noPlace")
            ) : item.kind === "DOCTOR" ? (
              <>
                {place.name}
                {place.hours.map((h) => ` · ${time(h.from)} – ${time(h.to)}`).join("")}
                {place.closed && <span className="block text-amber-700">{t("closedToday")}</span>}
              </>
            ) : null}
          </span>
        )}
      </div>
      {details && leg && stop && stop.meters !== null && (
        <span className="shrink-0 text-xs text-slate-500 tabular-nums">
          {t("legKm", { km: km(stop.meters) })}
        </span>
      )}
    </li>
  );
}
