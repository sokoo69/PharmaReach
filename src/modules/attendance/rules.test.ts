import { describe, expect, it } from "vitest";
import {
  checkLeave,
  countStatuses,
  dayStatus,
  dhakaTime,
  leaveDays,
  overlaps,
  weekdayOf,
} from "./rules";

const base = {
  today: "2026-12-07",
  weeklyOff: ["FRI"] as const,
  lateAfter: "10:00",
  firstCheckInAt: null,
  onLeave: false,
};

describe("attendance rules", () => {
  it("knows Dhaka time and weekdays", () => {
    expect(dhakaTime(new Date("2026-12-07T03:59:00Z"))).toBe("09:59");
    expect(weekdayOf("2026-12-04")).toBe("FRI");
  });
  it("present, late, leave, weekly off, absent, upcoming", () => {
    const at = (iso: string) => new Date(iso);
    expect(
      dayStatus({ ...base, day: "2026-12-06", firstCheckInAt: at("2026-12-06T04:00:00Z") }),
    ).toBe("PRESENT");
    expect(
      dayStatus({ ...base, day: "2026-12-06", firstCheckInAt: at("2026-12-06T04:01:00Z") }),
    ).toBe("LATE");
    // Worked on a Friday and while on leave: present.
    expect(
      dayStatus({
        ...base,
        day: "2026-12-04",
        onLeave: true,
        firstCheckInAt: at("2026-12-04T03:00:00Z"),
      }),
    ).toBe("PRESENT");
    expect(dayStatus({ ...base, day: "2026-12-04", onLeave: true })).toBe("ON_LEAVE");
    expect(dayStatus({ ...base, day: "2026-12-04" })).toBe("WEEKLY_OFF");
    expect(dayStatus({ ...base, day: "2026-12-06" })).toBe("ABSENT");
    expect(dayStatus({ ...base, day: "2026-12-08" })).toBe("UPCOMING");
  });
  it("counts a month", () => {
    expect(
      countStatuses(["PRESENT", "LATE", "WEEKLY_OFF", "ABSENT", "ON_LEAVE", "UPCOMING"]),
    ).toEqual({ PRESENT: 1, LATE: 1, ON_LEAVE: 1, WEEKLY_OFF: 1, ABSENT: 1, workdays: 4 });
  });
});

describe("leave rules", () => {
  it("skips weekly days off when counting", () => {
    expect(leaveDays("2026-12-03", "2026-12-06", ["FRI"])).toBe(3); // Thu–Sun
  });
  it("checks the range", () => {
    const t = { today: "2026-12-07", weeklyOff: ["FRI"] as const };
    expect(checkLeave({ ...t, startDate: "2026-12-10", endDate: "2026-12-09" })).toEqual({
      ok: false,
      reason: "end_before_start",
    });
    expect(checkLeave({ ...t, startDate: "2026-11-29", endDate: "2026-11-30" }).ok).toBe(false);
    expect(checkLeave({ ...t, startDate: "2026-12-11", endDate: "2026-12-11" })).toEqual({
      ok: false,
      reason: "no_working_days",
    });
    expect(checkLeave({ ...t, startDate: "2026-12-01", endDate: "2026-12-02" })).toEqual({
      ok: true,
      days: 2,
    });
  });
  it("detects overlap", () => {
    const a = { startDate: "2026-12-10", endDate: "2026-12-12" };
    expect(overlaps(a, { startDate: "2026-12-12", endDate: "2026-12-15" })).toBe(true);
    expect(overlaps(a, { startDate: "2026-12-13", endDate: "2026-12-15" })).toBe(false);
  });
});
