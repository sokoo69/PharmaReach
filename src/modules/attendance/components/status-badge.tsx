"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Num } from "@/components/ui/num";
import { cn } from "@/lib/cn";
import type { DayStatus } from "../rules";

const TONE = {
  PRESENT: "brand",
  LATE: "warning",
  ON_LEAVE: "neutral",
  WEEKLY_OFF: "neutral",
  ABSENT: "danger",
  UPCOMING: "neutral",
} as const;

export function DayStatusBadge({ status }: { status: DayStatus }) {
  const t = useTranslations("attendance.status");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}

/** Calendar cell colours (with a letter, so the grid does not rely on colour alone). */
export const CELL: Record<DayStatus, string> = {
  PRESENT: "bg-brand-100 text-brand-800",
  LATE: "bg-amber-100 text-amber-900",
  ON_LEAVE: "bg-sky-100 text-sky-900",
  WEEKLY_OFF: "bg-slate-100 text-slate-500",
  ABSENT: "bg-red-100 text-red-800",
  UPCOMING: "bg-white text-slate-300",
};

/** One person's month as a 7-column grid, Saturday first (the Bangladesh work week). */
export function MonthGrid({ days, statuses }: { days: string[]; statuses: (DayStatus | null)[] }) {
  const t = useTranslations("attendance");
  // Saturday = 0 … Friday = 6.
  const lead = (new Date(`${days[0]}T00:00:00Z`).getUTCDay() + 1) % 7;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {(["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const).map((d) => (
          <div key={d} className="py-1 font-medium text-slate-500">
            {t(`weekdays.${d}`)}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`lead-${i}`} />
        ))}
        {days.map((day, i) => {
          const s = statuses[i];
          return (
            <div
              key={day}
              title={s ? t(`status.${s}`) : t("notAssigned")}
              aria-label={`${day}: ${s ? t(`status.${s}`) : t("notAssigned")}`}
              className={cn(
                "flex h-11 flex-col items-center justify-center rounded",
                s ? CELL[s] : "bg-white text-slate-300",
              )}
            >
              <span className="font-medium">
                <Num value={Number(day.slice(8))} />
              </span>
              {s && s !== "UPCOMING" && <span className="text-[10px]">{t(`short.${s}`)}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
