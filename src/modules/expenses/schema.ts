import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { listQuerySchema } from "@/lib/pagination";
import type { ExpenseCalc, ExpenseRates } from "./rules";

export const EXPENSE_STATUSES = ["SUBMITTED", "APPROVED", "REJECTED"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

const day = z.string().refine(isIsoDay, { message: "invalid_date" });
const note = z
  .string()
  .trim()
  .max(300)
  .nullish()
  .transform((v) => v || null);

export const expenseDayQuerySchema = z.object({ day });

/** The MPO sends only the day (and a note): every amount is worked out by the server. */
export const expenseSubmitSchema = z.object({ day, note }).strict();
export type ExpenseSubmitInput = z.input<typeof expenseSubmitSchema>;
export type ExpenseSubmitData = z.output<typeof expenseSubmitSchema>;

export const expenseDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  note,
});
export type ExpenseDecisionData = z.output<typeof expenseDecisionSchema>;

export const expenseListQuerySchema = listQuerySchema.extend({
  status: z.enum(EXPENSE_STATUSES).optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid_month")
    .optional(),
  /** Only the viewer's own claims. */
  mine: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
export type ExpenseListQuery = z.output<typeof expenseListQuerySchema>;

/** One check-in on the route; legKm = distance from the previous stop (null for the first). */
export type RouteStopDto = {
  dcrId: string;
  name: string;
  kind: "doctor" | "pharmacy";
  at: string;
  legKm: string | null;
};

export type RouteSnapshot = {
  stops: (RouteStopDto & { lat: number; lng: number })[];
  routeKm: string;
  capped: boolean;
};

export type ExpenseDto = {
  id: string;
  mpo: { id: string; name: string };
  day: string;
  visits: number;
  km: string;
  routeKm: string;
  capped: boolean;
  outstation: boolean;
  da: string;
  ta: string;
  total: string;
  stops: RouteStopDto[];
  note: string | null;
  status: ExpenseStatus;
  submittedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

/** What a day's claim comes to now (before submitting), and the claim already sent if any. */
export type ExpensePreview = {
  day: string;
  rates: ExpenseRates;
  calc: ExpenseCalc;
  stops: RouteStopDto[];
  /** Check-ins that failed GPS verification: not on the route, not paid. */
  invalidVisits: number;
  existing: ExpenseDto | null;
};
