/**
 * Effective-dating rules (docs/DATABASE.md), on "YYYY-MM-DD" Dhaka days. ISO days compare correctly
 * as strings. endDate is exclusive: a row is active on day d when startDate <= d < endDate.
 */
export type DayRange = { startDate: string; endDate: string | null };

export function isActiveOn(row: DayRange, day: string): boolean {
  return row.startDate <= day && (row.endDate === null || row.endDate > day);
}

/** The row active on `day`, or null. Rows of one person never overlap, so there is at most one. */
export function effectiveOn<T extends DayRange>(rows: readonly T[], day: string): T | null {
  return rows.find((r) => isActiveOn(r, day)) ?? null;
}

export type RangeStatus = "CURRENT" | "UPCOMING" | "PAST";

export function rangeStatus(row: DayRange, today: string): RangeStatus {
  if (isActiveOn(row, today)) return "CURRENT";
  return row.startDate > today ? "UPCOMING" : "PAST";
}
