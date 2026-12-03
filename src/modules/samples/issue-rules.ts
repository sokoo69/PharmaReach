/**
 * Rules for giving samples on a doctor visit. Pure; unit-tested in issue-rules.test.ts.
 * The server checks them when the report is saved and again, under locks, at check-out.
 */
import { isExpired } from "./rules";

export type IssueLine = { batchId: string; qty: number };
export type HeldBatch = { batchId: string; expiry: string; held: number };

export type IssueReason =
  | "no_stock" // the MPO holds none of this batch
  | "insufficient_stock" // holds some, but less than asked
  | "batch_expired"
  | "sample_limit"; // the doctor would get more this month than the company allows

export type IssueCheck = { ok: true } | { ok: false; reason: IssueReason; batchId?: string };

/**
 * Can the MPO give these lines to the doctor on `day`? Each batch must be held in at least the asked
 * quantity and not be expired; the doctor's total for the month (all MPOs, all products), with this
 * visit added, must stay within `monthlyLimit` (0 = no samples at all).
 */
export function checkIssue(input: {
  lines: readonly IssueLine[];
  held: ReadonlyMap<string, HeldBatch>;
  day: string;
  doctorMonthTotal: number;
  monthlyLimit: number;
}): IssueCheck {
  for (const line of input.lines) {
    const batch = input.held.get(line.batchId);
    if (!batch || batch.held <= 0) return { ok: false, reason: "no_stock", batchId: line.batchId };
    if (isExpired(batch.expiry, input.day)) {
      return { ok: false, reason: "batch_expired", batchId: line.batchId };
    }
    if (line.qty > batch.held) {
      return { ok: false, reason: "insufficient_stock", batchId: line.batchId };
    }
  }
  const giving = input.lines.reduce((n, l) => n + l.qty, 0);
  if (giving > 0 && input.doctorMonthTotal + giving > input.monthlyLimit) {
    return { ok: false, reason: "sample_limit" };
  }
  return { ok: true };
}
