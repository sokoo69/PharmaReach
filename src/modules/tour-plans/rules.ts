/** Pure tour plan rules, shared by server and client (live warnings). Unit-tested in rules.test.ts. */
import { WEEKDAYS, type DoctorClass, type Weekday } from "@/modules/doctors/schema";
import type { FrequencyWarning, PlanItem } from "./schema";

/** How many months ahead (after the current one) can be planned. */
export const PLAN_AHEAD_MONTHS = 2;

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The current Dhaka month and the next PLAN_AHEAD_MONTHS, oldest first. */
export function plannableMonths(today: string): string[] {
  const current = today.slice(0, 7);
  return Array.from({ length: PLAN_AHEAD_MONTHS + 1 }, (_, i) => addMonths(current, i));
}

/** Every "YYYY-MM-DD" of a month. */
export function daysOf(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

/** Bangladesh weekday code of a day (Saturday-first week). */
export function weekdayOf(day: string): Weekday {
  const js = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return (["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const)[js];
}

/** Leading blank cells so the first day lands under its weekday in a Saturday-first grid. */
export const leadingBlanks = (month: string): number => WEEKDAYS.indexOf(weekdayOf(`${month}-01`));

/** Drops items outside the month and exact duplicates; keeps input order otherwise. */
export function normalizeItems(month: string, items: readonly PlanItem[]): PlanItem[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    if (i.date.slice(0, 7) !== month) return false;
    const key = `${i.date}|${i.doctorId ?? ""}|${i.pharmacyId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Doctors planned fewer days than their class frequency requires (company settings).
 * Only `doctors` are checked (the owner's own territory). Sorted by class (A first), then by the
 * biggest shortfall, then name.
 */
export function frequencyWarnings(
  doctors: readonly { id: string; name: string; doctorClass: DoctorClass }[],
  items: readonly PlanItem[],
  visitsPerMonth: Record<DoctorClass, number>,
): FrequencyWarning[] {
  const planned = new Map<string, number>();
  for (const i of items)
    if (i.doctorId) planned.set(i.doctorId, (planned.get(i.doctorId) ?? 0) + 1);
  return doctors
    .map((d) => ({
      doctorId: d.id,
      name: d.name,
      doctorClass: d.doctorClass,
      required: visitsPerMonth[d.doctorClass],
      planned: planned.get(d.id) ?? 0,
    }))
    .filter((w) => w.planned < w.required)
    .sort(
      (a, b) =>
        a.doctorClass.localeCompare(b.doctorClass) ||
        b.required - b.planned - (a.required - a.planned) ||
        a.name.localeCompare(b.name),
    );
}
