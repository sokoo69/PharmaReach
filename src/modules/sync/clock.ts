/**
 * Device time for offline writes. A visit recorded offline must keep the time it happened, so the
 * server accepts the phone's clock, but only inside a window; outside it the write becomes a
 * conflict for the user to see. Pure, unit-tested in clock.test.ts.
 */

/** A phone clock running this far ahead of the server is tolerated (small drift). */
export const MAX_AHEAD_MS = 5 * 60 * 1000;
/** Writes older than this are not accepted from the queue. */
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Writes delayed longer than this are marked as synced late (an offline signal). */
export const LATE_MS = 2 * 60 * 1000;

export type ClockCheck =
  | { ok: true; at: Date; delayMs: number; late: boolean }
  | { ok: false; code: "clock_ahead" | "too_old" | "invalid_time" };

export function checkClientTime(clientAt: string, now: Date = new Date()): ClockCheck {
  const at = new Date(clientAt);
  if (Number.isNaN(at.getTime())) return { ok: false, code: "invalid_time" };
  const delayMs = now.getTime() - at.getTime();
  if (delayMs < -MAX_AHEAD_MS) return { ok: false, code: "clock_ahead" };
  if (delayMs > MAX_AGE_MS) return { ok: false, code: "too_old" };
  // A phone slightly ahead is clamped to server time so nothing is stored in the future.
  return delayMs < 0
    ? { ok: true, at: now, delayMs: 0, late: false }
    : { ok: true, at, delayMs, late: delayMs > LATE_MS };
}
