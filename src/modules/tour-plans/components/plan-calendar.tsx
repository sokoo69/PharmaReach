"use client";

import { useTranslations } from "next-intl";
import { Num } from "@/components/ui/num";
import { cn } from "@/lib/cn";
import { WEEKDAYS } from "@/modules/doctors/schema";
import { daysOf, leadingBlanks, weekdayOf } from "../rules";

type Props = {
  month: string;
  counts: ReadonlyMap<string, number>;
  selected: string;
  today: string;
  onSelect: (day: string) => void;
};

/** Saturday-first month grid. Each day shows how many calls are planned. Friday is the weekly holiday. */
export function PlanCalendar({ month, counts, selected, today, onSelect }: Props) {
  const t = useTranslations("tourPlans");
  const tDays = useTranslations("doctorsPage.weekdays");
  const blanks = leadingBlanks(month);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2 sm:p-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-500">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1">
            {tDays(d)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label={t("calendar")}>
        {Array.from({ length: blanks }, (_, i) => (
          <div key={`b${i}`} aria-hidden />
        ))}
        {daysOf(month).map((day) => {
          const count = counts.get(day) ?? 0;
          const isSelected = day === selected;
          const friday = weekdayOf(day) === "FRI";
          return (
            <button
              key={day}
              type="button"
              role="gridcell"
              aria-selected={isSelected}
              aria-label={t("dayLabel", { day: Number(day.slice(8)), count })}
              onClick={() => onSelect(day)}
              className={cn(
                "flex min-h-12 flex-col items-center justify-center rounded-md border text-sm sm:min-h-16",
                isSelected
                  ? "border-brand-600 bg-brand-600 text-white"
                  : friday
                    ? "border-transparent bg-slate-50 text-slate-400 hover:bg-slate-100"
                    : "border-slate-200 text-slate-900 hover:bg-slate-50",
                day === today && !isSelected && "ring-brand-600 ring-2 ring-inset",
              )}
            >
              <span className="font-medium">
                <Num value={Number(day.slice(8))} />
              </span>
              {count > 0 && (
                <span
                  className={cn(
                    "mt-0.5 min-w-5 rounded-full px-1 text-xs font-semibold",
                    isSelected ? "text-brand-700 bg-white" : "bg-brand-50 text-brand-700",
                  )}
                >
                  <Num value={count} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
