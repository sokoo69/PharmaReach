import { describe, expect, it } from "vitest";
import { checkIssue, type HeldBatch } from "./issue-rules";

const held = (entries: [string, number, string?][]) =>
  new Map<string, HeldBatch>(
    entries.map(([batchId, n, expiry]) => [
      batchId,
      { batchId, held: n, expiry: expiry ?? "2027-06-30" },
    ]),
  );
const base = { day: "2026-12-03", doctorMonthTotal: 0, monthlyLimit: 10 };

describe("checkIssue", () => {
  it("blocks a batch the MPO holds none of (zero stock)", () => {
    expect(
      checkIssue({ ...base, lines: [{ batchId: "b1", qty: 1 }], held: held([["b1", 0]]) }),
    ).toEqual({ ok: false, reason: "no_stock", batchId: "b1" });
    expect(checkIssue({ ...base, lines: [{ batchId: "nope", qty: 1 }], held: held([]) })).toEqual({
      ok: false,
      reason: "no_stock",
      batchId: "nope",
    });
  });

  it("blocks asking for more than held, and allows exactly what is held", () => {
    expect(
      checkIssue({ ...base, lines: [{ batchId: "b1", qty: 4 }], held: held([["b1", 3]]) }),
    ).toMatchObject({ reason: "insufficient_stock" });
    expect(
      checkIssue({ ...base, lines: [{ batchId: "b1", qty: 3 }], held: held([["b1", 3]]) }),
    ).toEqual({ ok: true });
  });

  it("blocks expired batches (expiry day included)", () => {
    expect(
      checkIssue({
        ...base,
        lines: [{ batchId: "b1", qty: 1 }],
        held: held([["b1", 5, "2026-12-03"]]),
      }),
    ).toMatchObject({ reason: "batch_expired" });
  });

  it("keeps the doctor's month total within the company limit", () => {
    const lines = [
      { batchId: "b1", qty: 3 },
      { batchId: "b2", qty: 2 },
    ];
    const h = held([
      ["b1", 5],
      ["b2", 5],
    ]);
    expect(checkIssue({ ...base, lines, held: h, doctorMonthTotal: 5 })).toEqual({ ok: true }); // 5 + 5 = 10
    expect(checkIssue({ ...base, lines, held: h, doctorMonthTotal: 6 })).toEqual({
      ok: false,
      reason: "sample_limit",
    });
  });

  it("treats a limit of 0 as no samples, and an empty list as always fine", () => {
    expect(
      checkIssue({
        ...base,
        monthlyLimit: 0,
        lines: [{ batchId: "b1", qty: 1 }],
        held: held([["b1", 5]]),
      }),
    ).toMatchObject({ reason: "sample_limit" });
    expect(checkIssue({ ...base, monthlyLimit: 0, lines: [], held: held([]) })).toEqual({
      ok: true,
    });
  });
});
