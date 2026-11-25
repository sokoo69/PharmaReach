/**
 * Planned vs actual, per day. Pure: the service loads plan items and DCRs and this decides.
 * Unit-tested in deviation.test.ts. Days are Dhaka days "YYYY-MM-DD".
 *
 * A planned item's status:
 *   VISITED            a valid DCR linked to it (planItemId) on the planned day
 *   VISITED_OTHER_DAY  a valid DCR linked to it, but on another day
 *   INVALID            only invalid DCRs linked (e.g. check-in outside the GPS radius)
 *   MISSED             no DCR, and the day has passed
 *   PENDING            no DCR yet, today or later
 * A DCR with no planItemId is UNPLANNED. A DCR linked to another day's item is shown on the day it
 * happened with `plannedFor` set.
 */
import { daysOf } from "@/modules/tour-plans/rules";
import type { DayDeviation, DeviationTotals, ItemStatus } from "./schema";

export type PlannedInput = {
  id: string;
  date: string;
  doctorId: string | null;
  pharmacyId: string | null;
};
export type VisitInput = {
  id: string;
  /** Dhaka day of the check-in. */
  date: string;
  checkInAt: string;
  planItemId: string | null;
  valid: boolean;
  doctorId: string | null;
  pharmacyId: string | null;
};

export function itemStatus(
  item: PlannedInput,
  visits: readonly VisitInput[],
  today: string,
): { status: ItemStatus; visit: VisitInput | null } {
  const linked = visits.filter((v) => v.planItemId === item.id);
  const sameDay = linked.find((v) => v.valid && v.date === item.date);
  if (sameDay) return { status: "VISITED", visit: sameDay };
  const otherDay = linked.find((v) => v.valid);
  if (otherDay) return { status: "VISITED_OTHER_DAY", visit: otherDay };
  if (linked.length) return { status: "INVALID", visit: linked[0] };
  return { status: item.date < today ? "MISSED" : "PENDING", visit: null };
}

export function computeDeviation(input: {
  month: string;
  today: string;
  items: readonly PlannedInput[];
  visits: readonly VisitInput[];
}): { days: DayDeviation[]; totals: DeviationTotals } {
  const itemsById = new Map(input.items.map((i) => [i.id, i]));
  const days: DayDeviation[] = daysOf(input.month).map((date) => ({
    date,
    planned: [],
    actual: [],
    counts: {
      planned: 0,
      visited: 0,
      missed: 0,
      pending: 0,
      invalid: 0,
      otherDay: 0,
      unplanned: 0,
    },
  }));
  const byDate = new Map(days.map((d) => [d.date, d]));

  for (const item of input.items) {
    const day = byDate.get(item.date);
    if (!day) continue;
    const { status, visit } = itemStatus(item, input.visits, input.today);
    day.planned.push({
      ...item,
      status,
      visitId: visit?.id ?? null,
      visitDate: visit?.date ?? null,
    });
    day.counts.planned += 1;
    if (status === "VISITED") day.counts.visited += 1;
    else if (status === "MISSED") day.counts.missed += 1;
    else if (status === "PENDING") day.counts.pending += 1;
    else if (status === "INVALID") day.counts.invalid += 1;
    else day.counts.otherDay += 1;
  }

  for (const v of input.visits) {
    const day = byDate.get(v.date);
    if (!day) continue;
    const linked = v.planItemId ? itemsById.get(v.planItemId) : undefined;
    // A link to an item outside this plan (or a deleted one) counts as unplanned here.
    const unplanned = !linked;
    day.actual.push({
      id: v.id,
      checkInAt: v.checkInAt,
      doctorId: v.doctorId,
      pharmacyId: v.pharmacyId,
      valid: v.valid,
      unplanned,
      plannedFor: linked && linked.date !== v.date ? linked.date : null,
    });
    if (unplanned) day.counts.unplanned += 1;
  }
  for (const d of days) d.actual.sort((a, b) => a.checkInAt.localeCompare(b.checkInAt));

  const sum = (k: keyof DayDeviation["counts"]) => days.reduce((n, d) => n + d.counts[k], 0);
  // Adherence covers days that are over: planned calls on past days that were visited that day.
  const duePlanned = days
    .filter((d) => d.date < input.today)
    .reduce((n, d) => n + d.counts.planned - d.counts.pending, 0);
  const dueVisited = days
    .filter((d) => d.date < input.today)
    .reduce((n, d) => n + d.counts.visited, 0);
  return {
    days,
    totals: {
      planned: sum("planned"),
      visited: sum("visited"),
      missed: sum("missed"),
      pending: sum("pending"),
      invalid: sum("invalid"),
      otherDay: sum("otherDay"),
      unplanned: sum("unplanned"),
      adherencePct: duePlanned ? Math.round((dueVisited / duePlanned) * 100) : null,
    },
  };
}
