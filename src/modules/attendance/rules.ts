/**
 * Attendance and leave rules. Pure; unit-tested in rules.test.ts. Days are Dhaka calendar days
 * ("YYYY-MM-DD"); Bangladesh has no DST, so Dhaka time is UTC+6 all year.
 */
import { addDays } from "@/lib/dates";
import { WEEKDAYS, type Weekday } from "@/modules/doctors/schema";

export const DAY_STATUSES = [
  "PRESENT",
  "LATE",
  "ON_LEAVE",
  "WEEKLY_OFF",
  "ABSENT",
  "UPCOMING",
] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

const JS_DAY: Weekday[] = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
export const weekdayOf = (day: string): Weekday => JS_DAY[new Date(`${day}T00:00:00Z`).getUTCDay()];

/** "HH:mm" of an instant in Dhaka. */
export function dhakaTime(at: Date): string {
  const d = new Date(at.getTime() + 6 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export const isLate = (firstCheckInAt: Date, lateAfter: string): boolean =>
  dhakaTime(firstCheckInAt) > lateAfter;

/**
 * Worked beats everything (someone who checks in on a day off or on leave was present);
 * then approved leave; then the weekly day off; future days are upcoming; else absent.
 */
export function dayStatus(input: {
  day: string;
  today: string;
  weeklyOff: readonly Weekday[];
  lateAfter: string;
  firstCheckInAt: Date | null;
  onLeave: boolean;
}): DayStatus {
  if (input.firstCheckInAt)
    return isLate(input.firstCheckInAt, input.lateAfter) ? "LATE" : "PRESENT";
  if (input.onLeave) return "ON_LEAVE";
  if (input.weeklyOff.includes(weekdayOf(input.day))) return "WEEKLY_OFF";
  return input.day > input.today ? "UPCOMING" : "ABSENT";
}

/** Every day from start to end, both included. */
export function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Working days a leave takes: weekly days off in the range are not counted. */
export const leaveDays = (start: string, end: string, weeklyOff: readonly Weekday[]): number =>
  daysBetween(start, end).filter((d) => !weeklyOff.includes(weekdayOf(d))).length;

export const overlaps = (
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean => a.startDate <= b.endDate && b.startDate <= a.endDate;

export const MAX_LEAVE_SPAN_DAYS = 60;
/** Sick leave may be filed after the fact, up to this many days back. */
export const LEAVE_BACKDATE_DAYS = 7;

export type LeaveCheck =
  | { ok: true; days: number }
  | { ok: false; reason: "end_before_start" | "too_long" | "too_old" | "no_working_days" };

export function checkLeave(input: {
  startDate: string;
  endDate: string;
  today: string;
  weeklyOff: readonly Weekday[];
}): LeaveCheck {
  if (input.endDate < input.startDate) return { ok: false, reason: "end_before_start" };
  if (daysBetween(input.startDate, input.endDate).length > MAX_LEAVE_SPAN_DAYS)
    return { ok: false, reason: "too_long" };
  if (input.startDate < addDays(input.today, -LEAVE_BACKDATE_DAYS))
    return { ok: false, reason: "too_old" };
  const days = leaveDays(input.startDate, input.endDate, input.weeklyOff);
  return days > 0 ? { ok: true, days } : { ok: false, reason: "no_working_days" };
}

export type MonthCounts = Record<Exclude<DayStatus, "UPCOMING">, number> & { workdays: number };

/** Totals for a month row; workdays = days that were not weekly off, up to today. */
export function countStatuses(statuses: readonly DayStatus[]): MonthCounts {
  const c: MonthCounts = {
    PRESENT: 0,
    LATE: 0,
    ON_LEAVE: 0,
    WEEKLY_OFF: 0,
    ABSENT: 0,
    workdays: 0,
  };
  for (const s of statuses) {
    if (s === "UPCOMING") continue;
    c[s]++;
    if (s !== "WEEKLY_OFF") c.workdays++;
  }
  return c;
}

export { WEEKDAYS };
