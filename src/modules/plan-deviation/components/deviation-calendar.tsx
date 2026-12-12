"use client";

import { useTranslations } from "next-intl";
import { Num } from "@/components/ui/num";
import { cn } from "@/lib/cn";
import { WEEKDAYS } from "@/modules/doctors/schema";
import { leadingBlanks, weekdayOf } from "@/modules/tour-plans/rules";
import type { DayDeviation } from "../schema";

/** Tone of a day: red when calls were missed, green when everything due was visited. */
function dayTone(d: DayDeviation): string {
  const c = d.counts;
  if (c.missed > 0 || c.invalid > 0) return "border-red-300 bg-red-50";
  if (c.planned > 0 && c.pending === 0 && c.visited + c.otherDay === c.planned)
    return "border-brand-300 bg-brand-50";
  if (c.planned > 0) return "border-slate-200 bg-white";
  return "border-transparent bg-slate-50";
}

type Props = {
  month: string;
  days: DayDeviation[];
  selected: string;
  today: string;
  onSelect: (day: string) => void;
};

/** Month grid (Saturday first): "visited / planned" per day, missed in red, unplanned marked. */
export function DeviationCalendar({ month, days, selected, today, onSelect }: Props) {
  const t = useTranslations("planDeviation");
  const tDays = useTranslations("doctorsPage.weekdays");

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:p-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-500">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1">
            {tDays(d)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label={t("calendar")}>
        {Array.from({ length: leadingBlanks(month) }, (_, i) => (
          <div key={`b${i}`} aria-hidden />
        ))}
        {days.map((d) => {
          const c = d.counts;
          const isSelected = d.date === selected;
          return (
            <button
              key={d.date}
              type="button"
              role="gridcell"
              aria-selected={isSelected}
              aria-label={t("dayLabel", {
                day: Number(d.date.slice(8)),
                visited: c.visited,
                planned: c.planned,
                missed: c.missed,
                unplanned: c.unplanned,
              })}
              onClick={() => onSelect(d.date)}
              className={cn(
                "relative flex min-h-12 flex-col items-center justify-center rounded-md border text-sm sm:min-h-16",
                dayTone(d),
                weekdayOf(d.date) === "FRI" && c.planned === 0 && "text-slate-400",
                isSelected && "ring-2 ring-slate-900",
                d.date === today && !isSelected && "ring-brand-600 ring-2",
              )}
            >
              <span className="font-medium">
                <Num value={Number(d.date.slice(8))} />
              </span>
              {c.planned > 0 && (
                <span className="text-xs text-slate-700">
                  <Num value={c.visited} />/<Num value={c.planned} />
                </span>
              )}
              {c.unplanned > 0 && (
                <span
                  className="absolute top-1 right-1 size-2 rounded-full bg-amber-500"
                  aria-hidden
                />
              )}
            </button>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-slate-600">
        <li className="flex items-center gap-1.5">
          <span className="border-brand-300 bg-brand-50 size-3 rounded border" aria-hidden />
          {t("legendDone")}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-red-300 bg-red-50" aria-hidden />
          {t("legendMissed")}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-amber-500" aria-hidden />
          {t("legendUnplanned")}
        </li>
      </ul>
    </div>
  );
}
