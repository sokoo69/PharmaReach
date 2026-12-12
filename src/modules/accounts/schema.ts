import { z } from "zod";
import type { DayStatus } from "@/modules/attendance/rules";

export const accountsQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid_month"),
});

/** Money fields are Decimal strings. */
export type ClaimTotals = { count: number; total: string };
export type PendingExpenseRow = {
  mpo: { id: string; name: string };
  /** SUBMITTED: waiting for the line manager. */
  waiting: ClaimTotals;
  /** APPROVED: ready to be paid by Accounts. */
  payable: ClaimTotals;
  /** Day of the oldest claim that is not paid yet. */
  oldestDay: string;
};

export type PayoutRow = {
  month: string;
  status: "OPEN" | "FROZEN";
  /** MPOs with an incentive above zero. */
  people: number;
  total: string;
  openDisputes: number;
  paid: { on: string; reference: string; by: string } | null;
};

export type AttendanceOverview = {
  today: Partial<Record<DayStatus, number>>;
  /** Person-days of the month so far. */
  month: { workdays: number; present: number; late: number; onLeave: number; absent: number };
  /** (present + late) of the working days not on leave; null = no such days yet. */
  ratePct: number | null;
  /** Most absent first. */
  absentees: { id: string; name: string; territory: string | null; absent: number; late: number }[];
  pendingLeave: number;
};

export type AccountsOverview = {
  month: string;
  expenses: {
    waiting: ClaimTotals;
    payable: ClaimTotals;
    /** Paid in the chosen month (by payment day). */
    reimbursed: ClaimTotals;
    rows: PendingExpenseRow[];
  };
  payouts: PayoutRow[];
  attendance: AttendanceOverview;
};
