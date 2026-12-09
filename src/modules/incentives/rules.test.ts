import { describe, expect, it } from "vitest";
import { changedAmount, checkFreeze, computeIncentive, rank } from "./rules";

const rule = { thresholdPct: "90", ratePct: "2" };

describe("computeIncentive", () => {
  it("pays the rate on sales above the threshold amount", () => {
    // threshold 90% of 100000 = 90000; above = 20000; 2% = 400.
    expect(computeIncentive({ target: "100000", achieved: "110000", rule })).toEqual({
      eligible: true,
      thresholdAmount: "90000.00",
      aboveThreshold: "20000.00",
      amount: "400.00",
    });
  });

  it("exactly at the threshold: eligible, nothing above, zero amount", () => {
    expect(computeIncentive({ target: "100000", achieved: "90000", rule })).toMatchObject({
      eligible: true,
      amount: "0.00",
    });
  });

  it("below the threshold or without a target: nothing", () => {
    expect(computeIncentive({ target: "100000", achieved: "89999.99", rule })).toMatchObject({
      eligible: false,
      aboveThreshold: "0.00",
      amount: "0.00",
    });
    expect(computeIncentive({ target: "0", achieved: "5000", rule })).toMatchObject({
      eligible: false,
      amount: "0.00",
    });
  });

  it("handles decimal percentages and rounds half up to the paisa", () => {
    // threshold 87.5% of 1000.01 = 875.00875 → 875.01; above 124.99; 2.5% = 3.12475 → 3.12
    expect(
      computeIncentive({
        target: "1000.01",
        achieved: "1000.00",
        rule: { thresholdPct: "87.5", ratePct: "2.5" },
      }),
    ).toEqual({
      eligible: true,
      thresholdAmount: "875.01",
      aboveThreshold: "124.99",
      amount: "3.12",
    });
    // 0.5 paisa rounds up: above 0.25 at 2% = 0.005 → 0.01
    expect(computeIncentive({ target: "100", achieved: "90.25", rule }).amount).toBe("0.01");
  });

  it("a 0% threshold pays on all sales; exact for very large figures", () => {
    expect(
      computeIncentive({ target: "1", achieved: "50", rule: { thresholdPct: "0", ratePct: "10" } })
        .amount,
    ).toBe("5.00");
    const big = computeIncentive({
      target: "900000000000.00",
      achieved: "999999999999.99",
      rule: { thresholdPct: "100", ratePct: "99.99" },
    });
    expect(big.aboveThreshold).toBe("99999999999.99");
    expect(big.amount).toBe("99989999999.99");
  });
});

describe("rank", () => {
  const r = (name: string, pct: number | null, achieved = "0") => ({ name, pct, achieved });

  it("orders by %, then achieved value, then name; no target last", () => {
    const out = rank([r("C", 80, "10"), r("A", null, "999"), r("B", 120, "5"), r("D", 80, "20")]);
    expect(out.map((x) => [x.name, x.rank])).toEqual([
      ["B", 1],
      ["D", 2],
      ["C", 3],
      ["A", 4],
    ]);
  });

  it("equal % and value share a rank (1, 2, 2, 4)", () => {
    const out = rank([r("A", 100, "5"), r("B", 90, "5"), r("C", 90, "5"), r("D", 50, "5")]);
    expect(out.map((x) => x.rank)).toEqual([1, 2, 2, 4]);
    expect(out.map((x) => x.name)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("checkFreeze", () => {
  const base = {
    month: "2026-11",
    currentMonth: "2026-12",
    status: "OPEN" as const,
    runs: 1,
    openDisputes: 0,
  };
  it("a past, calculated month without open disputes can be frozen", () => {
    expect(checkFreeze(base)).toEqual({ ok: true });
  });
  it("refuses the current or a future month, uncalculated, disputed or frozen months", () => {
    expect(checkFreeze({ ...base, month: "2026-12" })).toMatchObject({ reason: "month_not_over" });
    expect(checkFreeze({ ...base, month: "2027-01" })).toMatchObject({ reason: "month_not_over" });
    expect(checkFreeze({ ...base, runs: 0 })).toMatchObject({ reason: "not_calculated" });
    expect(checkFreeze({ ...base, openDisputes: 2 })).toMatchObject({ reason: "open_disputes" });
    expect(checkFreeze({ ...base, status: "FROZEN" })).toMatchObject({ reason: "already_frozen" });
  });
});

describe("changedAmount", () => {
  it("compares in paisa; new results count as changed", () => {
    expect(changedAmount("10.00", "10")).toBe(false);
    expect(changedAmount("10.00", "10.01")).toBe(true);
    expect(changedAmount(undefined, "0.00")).toBe(true);
  });
});
