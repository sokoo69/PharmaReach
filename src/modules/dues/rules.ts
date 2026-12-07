/**
 * Due (outstanding) rules. Pure; unit-tested in rules.test.ts. Money in whole paisa.
 * The due moves only through: delivery (+ order total), payment (−), approved return (− credit).
 * It can go below zero: the pharmacy then has money in advance.
 */
import { fromPaisa, toPaisa } from "@/modules/orders/rules";

export type EntryKind = "DELIVERY" | "PAYMENT" | "RETURN";
export type Entry = { kind: EntryKind; at: string; amount: string; ref: string; id: string };

/** Signed effect on the due. */
export const effect = (e: Pick<Entry, "kind" | "amount">): number =>
  e.kind === "DELIVERY" ? toPaisa(e.amount) : -toPaisa(e.amount);

/**
 * A statement, newest first, with the due after each entry, worked backwards from today's due
 * (dues entered before the system started are in the oldest balance, not lost).
 */
export function statement(currentDue: string, entries: readonly Entry[]) {
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  let balance = toPaisa(currentDue);
  return sorted.map((e) => {
    const row = { ...e, balanceAfter: fromPaisa(balance) };
    balance -= effect(e);
    return row;
  });
}

export const addDue = (due: string, delta: number): string => fromPaisa(toPaisa(due) + delta);
