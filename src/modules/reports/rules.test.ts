import { describe, expect, it } from "vitest";
import { monthsIn, pct, proratedTarget, ratio } from "./rules";
import { reportParamsSchema } from "./schema";

describe("pct / ratio", () => {
  it("handles zero denominators and bigint", () => {
    expect(pct(1, 3)).toBe(33.3);
    expect(pct(BigInt(250), BigInt(1000), 2)).toBe(25);
    expect(pct(5, 0)).toBeNull();
    expect(ratio(7, 2)).toBe(3.5);
    expect(ratio(1, 0)).toBeNull();
  });
});

describe("monthsIn", () => {
  it("splits a range by month with the days inside it", () => {
    expect(monthsIn("2026-01-20", "2026-03-05")).toEqual([
      { month: "2026-01", days: 12, of: 31 },
      { month: "2026-02", days: 28, of: 28 },
      { month: "2026-03", days: 5, of: 31 },
    ]);
    expect(monthsIn("2026-12-31", "2027-01-01").map((m) => m.month)).toEqual([
      "2026-12",
      "2027-01",
    ]);
  });
});

describe("proratedTarget", () => {
  it("takes whole months fully and part months by days", () => {
    const t = new Map([
      ["2026-01", BigInt(3100000)], // ৳31,000
      ["2026-02", BigInt(2800000)],
    ]);
    expect(proratedTarget(t, "2026-01-01", "2026-02-28")).toBe(BigInt(5900000));
    expect(proratedTarget(t, "2026-01-01", "2026-01-10")).toBe(BigInt(1000000));
    // 1 of 3 days → 0.333… rounds half up per month.
    expect(proratedTarget(new Map([["2026-02", BigInt(100)]]), "2026-02-01", "2026-02-01")).toBe(
      BigInt(4),
    );
    expect(proratedTarget(t, "2026-05-01", "2026-05-31")).toBe(BigInt(0));
  });
});

describe("reportParamsSchema", () => {
  it("accepts up to 366 days in order", () => {
    expect(reportParamsSchema.safeParse({ from: "2026-01-01", to: "2026-12-31" }).success).toBe(
      true,
    );
    expect(reportParamsSchema.safeParse({ from: "2026-02-01", to: "2026-01-01" }).success).toBe(
      false,
    );
    expect(reportParamsSchema.safeParse({ from: "2025-01-01", to: "2026-01-02" }).success).toBe(
      false,
    );
    expect(reportParamsSchema.safeParse({ from: "2026-13-01", to: "2026-12-01" }).success).toBe(
      false,
    );
  });
});
