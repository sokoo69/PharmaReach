import { describe, expect, it } from "vitest";
import { pendingByApprover, planReminderMonth } from "./rules";

describe("planReminderMonth", () => {
  it.each([
    ["2026-12-25", "2027-01"],
    ["2026-12-31", "2027-01"],
    ["2026-04-30", "2026-05"],
    ["2027-02-28", "2027-03"], // 28th is also the last day: one reminder
    ["2027-01-01", "2027-01"],
    ["2027-01-05", "2027-01"],
    ["2026-12-24", null],
    ["2026-12-30", null],
    ["2026-12-02", null],
    ["2026-12-12", null],
  ])("%s → %s", (today, month) => expect(planReminderMonth(today)).toBe(month));
});

describe("pendingByApprover", () => {
  it("counts per approver and kind, and drops requests nobody can decide", () => {
    const got = pendingByApprover([
      { kind: "plans", approverId: "am" },
      { kind: "plans", approverId: "am" },
      { kind: "expenses", approverId: "am" },
      { kind: "leaves", approverId: "rm" },
      { kind: "leaves", approverId: null },
    ]);
    expect([...got]).toEqual([
      ["am", { plans: 2, leaves: 0, expenses: 1, counts: 0, total: 3 }],
      ["rm", { plans: 0, leaves: 1, expenses: 0, counts: 0, total: 1 }],
    ]);
  });
});
