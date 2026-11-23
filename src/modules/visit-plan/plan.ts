/**
 * Pure rules for the MPO home lists. Days are Dhaka calendar days "YYYY-MM-DD".
 * No I/O here, so every rule is unit-tested (plan.test.ts).
 */
import { addDays } from "@/lib/dates";
import type { DoctorClass } from "@/modules/doctors/schema";
import type { OccasionDto, VisitPlanRow } from "./schema";

export const daysInMonth = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** First day of the month and first day of the next month (exclusive end). */
export function monthRange(today: string): { from: string; to: string; month: string } {
  const month = today.slice(0, 7);
  const from = `${month}-01`;
  return { month, from, to: addDays(from, daysInMonth(month)) };
}

type PlanDoctor = { id: string; name: string; doctorClass: DoctorClass; specialty: string };

/**
 * A doctor needing N visits a month has them spread evenly: visit k is due on day
 * ceil(k × daysInMonth / N). Doctors with all N visits done (or N = 0) are left out.
 * OVERDUE: the next visit's due day has passed. DUE: still on schedule.
 * Sorted overdue first, then by due day, then by class (A first) and name.
 */
export function planVisits(input: {
  doctors: readonly PlanDoctor[];
  visits: ReadonlyMap<string, number>;
  visitsPerMonth: Record<DoctorClass, number>;
  today: string;
}): VisitPlanRow[] {
  const { month } = monthRange(input.today);
  const days = daysInMonth(month);
  const todayDay = Number(input.today.slice(8, 10));

  const rows: VisitPlanRow[] = [];
  for (const d of input.doctors) {
    const required = input.visitsPerMonth[d.doctorClass];
    const done = input.visits.get(d.id) ?? 0;
    if (required <= 0 || done >= required) continue;
    const dueDay = Math.ceil(((done + 1) * days) / required);
    rows.push({
      doctorId: d.id,
      name: d.name,
      specialty: d.specialty,
      doctorClass: d.doctorClass,
      required,
      done,
      nextDueDate: `${month}-${String(dueDay).padStart(2, "0")}`,
      status: dueDay < todayDay ? "OVERDUE" : "DUE",
    });
  }
  const rank = { OVERDUE: 0, DUE: 1 } as const;
  return rows.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      a.nextDueDate.localeCompare(b.nextDueDate) ||
      a.doctorClass.localeCompare(b.doctorClass) ||
      a.name.localeCompare(b.name),
  );
}

/** The date's month-day in `year`; 29 Feb falls on 28 Feb in non-leap years. */
function inYear(day: string, year: number): string {
  const md = day.slice(5);
  if (md === "02-29" && daysInMonth(`${year}-02`) === 28) return `${year}-02-28`;
  return `${year}-${md}`;
}

/** Next occurrence on or after `today` (this year or next). */
function nextOccurrence(day: string, today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = inYear(day, year);
  return thisYear >= today ? thisYear : inYear(day, year + 1);
}

type OccasionDoctor = {
  id: string;
  name: string;
  territoryCode: string;
  birthday: string | null;
  anniversary: string | null;
};

/**
 * Birthdays and anniversaries from today through today + (days - 1), soonest first.
 * `years` is the age / anniversary number reached on that date.
 */
export function upcomingOccasions(
  doctors: readonly OccasionDoctor[],
  today: string,
  days = 7,
): OccasionDto[] {
  const last = addDays(today, days - 1);
  const out: OccasionDto[] = [];
  for (const d of doctors) {
    for (const kind of ["BIRTHDAY", "ANNIVERSARY"] as const) {
      const original = kind === "BIRTHDAY" ? d.birthday : d.anniversary;
      if (!original) continue;
      const date = nextOccurrence(original, today);
      if (date > last) continue;
      const years = Number(date.slice(0, 4)) - Number(original.slice(0, 4));
      out.push({
        doctorId: d.id,
        name: d.name,
        territoryCode: d.territoryCode,
        kind,
        date,
        years: years > 0 ? years : null,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
