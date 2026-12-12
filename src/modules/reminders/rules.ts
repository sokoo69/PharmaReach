/** Pure reminder rules, unit-tested in rules.test.ts. Days are Dhaka calendar days. */
import { daysInMonth } from "@/modules/visit-plan/plan";
import { addMonths } from "@/modules/tour-plans/rules";

/**
 * The month whose missing tour plan is worth a reminder today, or null. Next month's plan: on the
 * 25th, the 28th and the last day of the month. Still missing when the month has begun: on the
 * 1st, 3rd and 5th. A few fixed days instead of every day, so people keep reading them.
 */
export function planReminderMonth(today: string): string | null {
  const month = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  if ([1, 3, 5].includes(day)) return month;
  if ([25, 28, daysInMonth(month)].includes(day)) return addMonths(month, 1);
  return null;
}

export const PENDING_KINDS = ["plans", "leaves", "expenses", "counts"] as const;
export type PendingKind = (typeof PENDING_KINDS)[number];
export type PendingCounts = Record<PendingKind, number> & { total: number };

/** Groups waiting requests by the person who has to decide; requests with nobody are left out. */
export function pendingByApprover(
  rows: readonly { kind: PendingKind; approverId: string | null }[],
): Map<string, PendingCounts> {
  const out = new Map<string, PendingCounts>();
  for (const { kind, approverId } of rows) {
    if (!approverId) continue;
    const c = out.get(approverId) ?? { plans: 0, leaves: 0, expenses: 0, counts: 0, total: 0 };
    c[kind]++;
    c.total++;
    out.set(approverId, c);
  }
  return out;
}
