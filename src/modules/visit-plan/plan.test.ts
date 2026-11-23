import { describe, expect, it } from "vitest";
import { daysInMonth, monthRange, planVisits, upcomingOccasions } from "./plan";

const freq = { A: 4, B: 2, C: 1 };
const doc = (id: string, doctorClass: "A" | "B" | "C", name = id) => ({
  id,
  name,
  doctorClass,
  specialty: "Medicine",
});

describe("month helpers", () => {
  it("knows month lengths, including leap February", () => {
    expect([daysInMonth("2026-11"), daysInMonth("2026-02"), daysInMonth("2028-02")]).toEqual([
      30, 28, 29,
    ]);
  });
  it("gives an exclusive month range across the year end", () => {
    expect(monthRange("2026-12-15")).toEqual({
      month: "2026-12",
      from: "2026-12-01",
      to: "2027-01-01",
    });
  });
});

describe("planVisits", () => {
  const plan = (
    today: string,
    visits: Record<string, number>,
    doctors = [doc("a", "A"), doc("b", "B"), doc("c", "C")],
  ) =>
    planVisits({ doctors, visits: new Map(Object.entries(visits)), visitsPerMonth: freq, today });

  it("spreads class A's 4 visits over a 30-day month (days 8, 15, 23, 30)", () => {
    const at = (visits: number, today: string) => plan(today, { a: visits }, [doc("a", "A")])[0];
    expect(at(0, "2026-11-01").nextDueDate).toBe("2026-11-08");
    expect(at(1, "2026-11-01").nextDueDate).toBe("2026-11-15");
    expect(at(2, "2026-11-01").nextDueDate).toBe("2026-11-23");
    expect(at(3, "2026-11-01").nextDueDate).toBe("2026-11-30");
  });

  it("is DUE on the due day and OVERDUE the day after", () => {
    expect(plan("2026-11-08", {}, [doc("a", "A")])[0].status).toBe("DUE");
    expect(plan("2026-11-09", {}, [doc("a", "A")])[0].status).toBe("OVERDUE");
  });

  it("catching up clears the overdue state", () => {
    expect(plan("2026-11-10", { a: 1 }, [doc("a", "A")])[0]).toMatchObject({
      status: "DUE",
      done: 1,
      required: 4,
    });
  });

  it("leaves out doctors whose visits are complete or whose class needs none", () => {
    const rows = planVisits({
      doctors: [doc("a", "A"), doc("c", "C")],
      visits: new Map([["a", 4]]),
      visitsPerMonth: { A: 4, B: 2, C: 0 },
      today: "2026-11-20",
    });
    expect(rows).toEqual([]);
  });

  it("sorts overdue first, then by due date, then class and name", () => {
    // Nov 20: A (0 visits, due 8th) and B (0, due 15th) are overdue; C (due 30th) is due.
    const rows = plan("2026-11-20", {}, [
      doc("c", "C"),
      doc("b", "B"),
      doc("a2", "A", "Zaman"),
      doc("a1", "A", "Alam"),
    ]);
    expect(rows.map((r) => [r.doctorId, r.status])).toEqual([
      ["a1", "OVERDUE"],
      ["a2", "OVERDUE"],
      ["b", "OVERDUE"],
      ["c", "DUE"],
    ]);
  });
});

describe("upcomingOccasions", () => {
  const d = (id: string, birthday: string | null, anniversary: string | null = null) => ({
    id,
    name: id,
    territoryCode: "T1",
    birthday,
    anniversary,
  });

  it("includes today through 6 days ahead, soonest first, with years reached", () => {
    const list = upcomingOccasions(
      [
        d("today", "1970-11-23"),
        d("in6", "1980-11-29"),
        d("in7", "1980-11-30"),
        d("past", "1980-11-22"),
      ],
      "2026-11-23",
    );
    expect(list.map((o) => [o.doctorId, o.date, o.years])).toEqual([
      ["today", "2026-11-23", 56],
      ["in6", "2026-11-29", 46],
    ]);
  });

  it("wraps across the year end", () => {
    const list = upcomingOccasions(
      [d("ny", "1975-01-02"), d("nye", null, "2000-12-31")],
      "2026-12-29",
    );
    expect(list.map((o) => [o.doctorId, o.kind, o.date, o.years])).toEqual([
      ["nye", "ANNIVERSARY", "2026-12-31", 26],
      ["ny", "BIRTHDAY", "2027-01-02", 52],
    ]);
  });

  it("puts 29 February on 28 February in non-leap years", () => {
    expect(upcomingOccasions([d("leap", "1980-02-29")], "2027-02-25")[0].date).toBe("2027-02-28");
    expect(upcomingOccasions([d("leap", "1980-02-29")], "2028-02-25")[0].date).toBe("2028-02-29");
  });

  it("lists birthday and anniversary separately for the same doctor", () => {
    const list = upcomingOccasions([d("both", "1970-11-24", "1999-11-25")], "2026-11-23");
    expect(list.map((o) => o.kind)).toEqual(["BIRTHDAY", "ANNIVERSARY"]);
  });
});
