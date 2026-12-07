import { describe, expect, it } from "vitest";
import { addDue, statement } from "./rules";

describe("due rules", () => {
  it("works the balance backwards from today's due, newest first", () => {
    const rows = statement("150.00", [
      { id: "1", kind: "DELIVERY", at: "2026-12-01T10:00:00Z", amount: "300.00", ref: "O1" },
      { id: "2", kind: "PAYMENT", at: "2026-12-03T10:00:00Z", amount: "100.00", ref: "cash" },
      { id: "3", kind: "RETURN", at: "2026-12-05T10:00:00Z", amount: "50.00", ref: "R1" },
    ]);
    expect(rows.map((r) => [r.id, r.balanceAfter])).toEqual([
      ["3", "150.00"],
      ["2", "200.00"],
      ["1", "300.00"],
    ]);
  });
  it("lets a payment take the due below zero (advance)", () => {
    expect(addDue("10.00", -2500)).toBe("-15.00");
  });
});
