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
