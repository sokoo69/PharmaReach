import { describe, expect, it } from "vitest";
import {
  addMonths,
  daysOf,
  frequencyWarnings,
  leadingBlanks,
  normalizeItems,
  plannableMonths,
  weekdayOf,
} from "./rules";

describe("calendar helpers", () => {
  it("lists the current Dhaka month and the next two, across the year end", () => {
    expect(plannableMonths("2026-11-25")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
  });

  it("knows the days of a month", () => {
    expect(daysOf("2028-02")).toHaveLength(29);
    expect(daysOf("2026-11").at(-1)).toBe("2026-11-30");
  });

  it("places the 1st under its weekday in a Saturday-first grid", () => {
    expect(weekdayOf("2026-11-01")).toBe("SUN");
    expect(leadingBlanks("2026-11")).toBe(1); // SAT | SUN(1st)
    expect(leadingBlanks("2026-08")).toBe(0); // 1 Aug 2026 is a Saturday
    expect(leadingBlanks("2026-05")).toBe(6); // 1 May 2026 is a Friday
  });
});

describe("normalizeItems", () => {
  it("drops other months' days and exact duplicates", () => {
    const items = [
      { date: "2026-11-02", doctorId: "a", pharmacyId: null },
      { date: "2026-11-02", doctorId: "a", pharmacyId: null },
      { date: "2026-12-01", doctorId: "a", pharmacyId: null },
      { date: "2026-11-02", doctorId: null, pharmacyId: "p" },
      { date: "2026-11-03", doctorId: "a", pharmacyId: null },
    ];
    expect(normalizeItems("2026-11", items)).toEqual([items[0], items[3], items[4]]);
  });
});

describe("frequencyWarnings", () => {
  const doctors = [
    { id: "a1", name: "Zaman", doctorClass: "A" as const },
    { id: "a2", name: "Alam", doctorClass: "A" as const },
    { id: "b1", name: "Bari", doctorClass: "B" as const },
    { id: "c1", name: "Chowdhury", doctorClass: "C" as const },
  ];
  const day = (n: number, doctorId: string) => ({
    date: `2026-11-${String(n).padStart(2, "0")}`,
    doctorId,
    pharmacyId: null,
  });

  it("warns for each doctor planned fewer days than their class requires", () => {
    const items = [
      day(1, "a1"),
      day(8, "a1"),
      day(2, "a2"),
      day(9, "a2"),
      day(16, "a2"),
      day(23, "a2"),
      day(3, "b1"),
    ];
    expect(frequencyWarnings(doctors, items, { A: 4, B: 2, C: 1 })).toEqual([
      { doctorId: "a1", name: "Zaman", doctorClass: "A", required: 4, planned: 2 },
      { doctorId: "b1", name: "Bari", doctorClass: "B", required: 2, planned: 1 },
      { doctorId: "c1", name: "Chowdhury", doctorClass: "C", required: 1, planned: 0 },
    ]);
  });

  it("orders by class, then biggest shortfall, then name; ignores pharmacies and classes needing 0", () => {
    const items = [day(1, "a1"), { date: "2026-11-01", doctorId: null, pharmacyId: "a2" }];
    const w = frequencyWarnings(doctors, items, { A: 4, B: 2, C: 0 });
    expect(w.map((x) => [x.doctorId, x.planned])).toEqual([
      ["a2", 0],
      ["a1", 1],
      ["b1", 0],
    ]);
  });
});
