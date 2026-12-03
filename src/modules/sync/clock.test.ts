import { describe, expect, it } from "vitest";
import { checkClientTime, LATE_MS, MAX_AGE_MS, MAX_AHEAD_MS } from "./clock";

const NOW = new Date("2026-11-25T08:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe("checkClientTime", () => {
  it("accepts a fresh write as-is", () => {
    expect(checkClientTime(ago(1_000), NOW)).toEqual({
      ok: true,
      at: new Date(ago(1_000)),
      delayMs: 1_000,
      late: false,
    });
  });

  it("keeps the real time of an offline write and marks it late", () => {
    const r = checkClientTime(ago(3 * 60 * 60 * 1000), NOW);
    expect(r).toMatchObject({ ok: true, late: true, delayMs: 3 * 60 * 60 * 1000 });
    expect(checkClientTime(ago(LATE_MS + 1), NOW)).toMatchObject({ late: true });
    expect(checkClientTime(ago(LATE_MS), NOW)).toMatchObject({ late: false });
  });

  it("clamps a slightly fast phone clock to server time", () => {
    expect(checkClientTime(ago(-60_000), NOW)).toEqual({
      ok: true,
      at: NOW,
      delayMs: 0,
      late: false,
    });
    expect(checkClientTime(ago(-MAX_AHEAD_MS), NOW)).toMatchObject({ ok: true });
  });

  it("rejects a clock far in the future, very old writes and garbage", () => {
    expect(checkClientTime(ago(-MAX_AHEAD_MS - 1), NOW)).toEqual({
      ok: false,
      code: "clock_ahead",
    });
    expect(checkClientTime(ago(MAX_AGE_MS + 1), NOW)).toEqual({ ok: false, code: "too_old" });
    expect(checkClientTime("yesterday", NOW)).toEqual({ ok: false, code: "invalid_time" });
  });
});
