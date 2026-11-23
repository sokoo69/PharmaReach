/** Business timezone. Bangladesh has no DST, so the offset is fixed at UTC+6. */
export const APP_TIME_ZONE = "Asia/Dhaka";
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** "YYYY-MM-DD" in Dhaka → the UTC instant when that day starts. */
export function dhakaDayStart(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - DHAKA_OFFSET_MS);
}

/** "YYYY-MM-DD" in Dhaka → the UTC instant when the next day starts (exclusive end). */
export function dhakaDayEnd(isoDate: string): Date {
  return new Date(dhakaDayStart(isoDate).getTime() + 24 * 60 * 60 * 1000);
}

export const isoDateSchemaPattern = /^\d{4}-\d{2}-\d{2}$/;

/** The Dhaka calendar day ("YYYY-MM-DD") that an instant falls on. */
export function dhakaDate(instant: Date): string {
  return new Date(instant.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" ↔ the Date Prisma uses for a @db.Date column (UTC midnight of that day). */
export const dayToDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
export const dateToDay = (date: Date): string => date.toISOString().slice(0, 10);

/** True for a real calendar day in "YYYY-MM-DD" form (rejects 2026-02-30). */
export function isIsoDay(value: string): boolean {
  if (!isoDateSchemaPattern.test(value)) return false;
  const d = dayToDate(value);
  return !Number.isNaN(d.getTime()) && dateToDay(d) === value;
}

/** "YYYY-MM-DD" plus n days. */
export const addDays = (day: string, n: number): string =>
  dateToDay(new Date(dayToDate(day).getTime() + n * 24 * 60 * 60 * 1000));
