import { describe, expect, it } from "vitest";
import { computeDeviation, itemStatus, type PlannedInput, type VisitInput } from "./deviation";

const item = (id: string, date: string, doctorId = `doc-${id}`): PlannedInput => ({
  id,
  date,
  doctorId,
  pharmacyId: null,
});
const visit = (id: string, date: string, over: Partial<VisitInput> = {}): VisitInput => ({
  id,
  date,
  checkInAt: `${date}T05:00:00.000Z`,
  planItemId: null,
  valid: true,
  doctorId: "doc-x",
  pharmacyId: null,
  ...over,
});
const TODAY = "2026-11-20";

describe("itemStatus", () => {
  it("is VISITED for a valid linked visit on the planned day", () => {
    const r = itemStatus(
      item("i1", "2026-11-10"),
      [visit("v1", "2026-11-10", { planItemId: "i1" })],
      TODAY,
    );
    expect(r).toMatchObject({ status: "VISITED", visit: { id: "v1" } });
  });

  it("is VISITED_OTHER_DAY when the linked visit happened another day", () => {
    const r = itemStatus(
      item("i1", "2026-11-10"),
      [visit("v1", "2026-11-12", { planItemId: "i1" })],
      TODAY,
    );
    expect(r.status).toBe("VISITED_OTHER_DAY");
  });

  it("prefers a valid same-day visit over an invalid or other-day one", () => {
    const visits = [
      visit("bad", "2026-11-10", { planItemId: "i1", valid: false }),
      visit("late", "2026-11-11", { planItemId: "i1" }),
      visit("good", "2026-11-10", { planItemId: "i1" }),
    ];
    expect(itemStatus(item("i1", "2026-11-10"), visits, TODAY).visit?.id).toBe("good");
  });

  it("is INVALID when only invalid visits are linked", () => {
    const r = itemStatus(
      item("i1", "2026-11-10"),
      [visit("v1", "2026-11-10", { planItemId: "i1", valid: false })],
      TODAY,
    );
    expect(r.status).toBe("INVALID");
  });

  it("is MISSED for past days and PENDING for today or later without a visit", () => {
    expect(itemStatus(item("i1", "2026-11-19"), [], TODAY).status).toBe("MISSED");
    expect(itemStatus(item("i1", TODAY), [], TODAY).status).toBe("PENDING");
    expect(itemStatus(item("i1", "2026-11-25"), [], TODAY).status).toBe("PENDING");
  });

  it("ignores a visit to the same doctor that is not linked to the item", () => {
    const r = itemStatus(
      item("i1", "2026-11-10", "d1"),
      [visit("v1", "2026-11-10", { doctorId: "d1" })],
      TODAY,
    );
    expect(r.status).toBe("MISSED");
  });
});

describe("computeDeviation", () => {
  const items = [
    item("i1", "2026-11-10"),
    item("i2", "2026-11-10"),
    item("i3", "2026-11-11"),
    item("i4", "2026-11-25"),
  ];
  const visits = [
    visit("v1", "2026-11-10", { planItemId: "i1" }),
    visit("v2", "2026-11-10"), // unplanned
    visit("v3", "2026-11-12", { planItemId: "i3" }), // i3 done a day late
    visit("v4", "2026-11-12", { planItemId: "someone-elses-item" }),
  ];
  const r = computeDeviation({ month: "2026-11", today: TODAY, items, visits });
  const day = (d: string) => r.days.find((x) => x.date === d)!;

  it("has one entry per day of the month", () => {
    expect(r.days).toHaveLength(30);
  });

  it("counts planned outcomes and unplanned visits per day", () => {
    expect(day("2026-11-10").counts).toMatchObject({
      planned: 2,
      visited: 1,
      missed: 1,
      unplanned: 1,
    });
    expect(day("2026-11-11").counts).toMatchObject({ planned: 1, otherDay: 1, missed: 0 });
    expect(day("2026-11-25").counts).toMatchObject({ planned: 1, pending: 1 });
  });

  it("shows visits on the day they happened, flagging unplanned and late ones", () => {
    expect(day("2026-11-10").actual.map((a) => [a.id, a.unplanned, a.plannedFor])).toEqual([
      ["v1", false, null],
      ["v2", true, null],
    ]);
    expect(day("2026-11-12").actual.map((a) => [a.id, a.unplanned, a.plannedFor])).toEqual([
      ["v3", false, "2026-11-11"],
      ["v4", true, null],
    ]);
  });

  it("totals the month; adherence covers past days only (same-day visits / planned)", () => {
    expect(r.totals).toEqual({
      planned: 4,
      visited: 1,
      missed: 1,
      pending: 1,
      invalid: 0,
      otherDay: 1,
      unplanned: 2,
      adherencePct: 33, // 1 of 3 calls planned on past days was visited that day
    });
  });

  it("has no adherence before anything is due", () => {
    const early = computeDeviation({ month: "2026-11", today: "2026-11-01", items, visits: [] });
    expect(early.totals.adherencePct).toBeNull();
  });
});
