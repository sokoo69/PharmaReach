"use client";

import { Stethoscope, Store } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { dayToDate } from "@/lib/dates";
import type { DayDeviation, DeviationReport, ItemStatus } from "../schema";

const STATUS_TONE: Record<ItemStatus, "brand" | "warning" | "danger" | "neutral"> = {
  VISITED: "brand",
  VISITED_OTHER_DAY: "warning",
  INVALID: "danger",
  MISSED: "danger",
  PENDING: "neutral",
};

type Names = Pick<DeviationReport, "doctors" | "pharmacies">;

function Target({
  names,
  doctorId,
  pharmacyId,
}: {
  names: Names;
  doctorId: string | null;
  pharmacyId: string | null;
}) {
  const t = useTranslations("planDeviation");
  const doctor = doctorId ? names.doctors[doctorId] : undefined;
  const pharmacy = pharmacyId ? names.pharmacies[pharmacyId] : undefined;
  const Icon = doctorId ? Stethoscope : Store;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
      {doctor && <Badge>{doctor.doctorClass}</Badge>}
      <span className="truncate text-sm font-medium text-slate-900">
        {doctor?.name ?? pharmacy?.name ?? t("unknown")}
      </span>
    </div>
  );
}

/** One day: planned calls with their outcome, then every visit made that day. */
export function DeviationDay({ day, names }: { day: DayDeviation; names: Names }) {
  const t = useTranslations("planDeviation");
  const format = useFormatter();
  const short = (d: string) =>
    format.dateTime(dayToDate(d), { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <h2 className="text-base font-semibold text-slate-900">
        {format.dateTime(dayToDate(day.date), {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        })}
      </h2>
      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-slate-700">
          {t("plannedTitle", { count: day.planned.length })}
        </h3>
        {day.planned.length === 0 ? (
          <p className="text-slate-500">{t("nothingPlanned")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {day.planned.map((p) => (
              <li key={p.id} className="flex min-h-11 items-center gap-3 py-1.5">
                <Target names={names} doctorId={p.doctorId} pharmacyId={p.pharmacyId} />
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <Badge tone={STATUS_TONE[p.status]}>{t(`status.${p.status}`)}</Badge>
                  {p.status === "VISITED_OTHER_DAY" && p.visitDate && (
                    <span className="text-xs text-slate-500">
                      {t("visitedOn", { date: short(p.visitDate) })}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
        <h3 className="font-medium text-slate-700">
          {t("actualTitle", { count: day.actual.length })}
        </h3>
        {day.actual.length === 0 ? (
          <p className="text-slate-500">{t("noVisits")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {day.actual.map((a) => (
              <li
                key={a.id}
                className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5"
              >
                <Link
                  href={`/dcr/${a.id}`}
                  className="text-brand-700 w-12 shrink-0 font-mono text-xs hover:underline"
                  aria-label={t("openReport")}
                >
                  {format.dateTime(new Date(a.checkInAt), { timeStyle: "short" })}
                </Link>
                <Target names={names} doctorId={a.doctorId} pharmacyId={a.pharmacyId} />
                <span className="flex flex-wrap gap-1">
                  {a.unplanned && <Badge tone="warning">{t("unplanned")}</Badge>}
                  {a.plannedFor && <Badge>{t("plannedFor", { date: short(a.plannedFor) })}</Badge>}
                  {!a.valid && <Badge tone="danger">{t("invalidVisit")}</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
