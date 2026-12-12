"use client";

import { useFormatter, useTranslations } from "next-intl";
import { dayToDate } from "@/lib/dates";

/**
 * Dates with a month written out. The names come from our own texts: Node and the browsers do not
 * spell every Bangla month the same, which breaks hydration. Short dates can use format.dateTime.
 */
export function useDates() {
  const t = useTranslations("common");
  const format = useFormatter();
  const plain = (n: number) => format.number(n, { useGrouping: false });
  /** 1-12 → "December" */
  const monthName = (month: number) => t(`monthNames.${month as 1}`);
  const dayMonth = (day: string) =>
    t("dayMonth", {
      weekday: format.dateTime(dayToDate(day), { weekday: "long", timeZone: "UTC" }),
      day: plain(Number(day.slice(8, 10))),
      month: monthName(Number(day.slice(5, 7))),
    });
  return {
    monthName,
    /** "2026-12" → "December 2026" */
    monthYear: (month: string) =>
      `${monthName(Number(month.slice(5, 7)))} ${plain(Number(month.slice(0, 4)))}`,
    /** "2026-12-05" → "Saturday, 5 December" */
    dayMonth,
    /** "2026-12-05" → "Saturday, 5 December 2026" */
    fullDay: (day: string) => `${dayMonth(day)} ${plain(Number(day.slice(0, 4)))}`,
  };
}
