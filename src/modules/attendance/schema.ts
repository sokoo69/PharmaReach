import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import type { LeaveType } from "@/modules/leave/schema";
import type { DayStatus, MonthCounts } from "./rules";

export const dayQuerySchema = z.object({
  day: z.string().refine(isIsoDay, { message: "invalid_date" }),
});
export const monthQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid_month"),
  /** Only this person (the viewer, or someone in scope). */
  userId: z.string().max(40).optional(),
});

export type Person = {
  id: string;
  name: string;
  territory: { code: string; name: string } | null;
};

export type DailyRow = Person & {
  status: DayStatus;
  /** ISO, first check-in of the day. */
  firstCheckInAt: string | null;
  visits: number;
  validVisits: number;
  leaveType: LeaveType | null;
};

export type DailyAttendance = {
  day: string;
  rows: DailyRow[];
  counts: Partial<Record<DayStatus, number>>;
};

export type MonthRow = Person & {
  counts: MonthCounts;
  /** One entry per day of the month; null = not assigned that day. */
  days: (DayStatus | null)[];
};

export type MonthlyAttendance = { month: string; days: string[]; rows: MonthRow[] };
