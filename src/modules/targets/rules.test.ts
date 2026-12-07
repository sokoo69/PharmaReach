import { describe, expect, it } from "vitest";
import { achievementPct, EVEN_WEIGHTS, isEven, splitInteger, splitTarget, sumMoney } from "./rules";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("splitInteger", () => {
  it("splits evenly when it divides", () => {
    expect(splitInteger(1200, EVEN_WEIGHTS)).toEqual(Array(12).fill(100));
  });

  it("gives leftovers to the earliest months on an even split, and always adds up", () => {
    const parts = splitInteger(1000, EVEN_WEIGHTS); // 83 × 12 = 996, 4 left
    expect(parts).toEqual([84, 84, 84, 84, 83, 83, 83, 83, 83, 83, 83, 83]);
    expect(sum(parts)).toBe(1000);
  });

  it("follows weights (seasonality), largest remainders first", () => {
    const w = [2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0];
    const parts = splitInteger(100, w); // W = 12
    expect(parts[11]).toBe(0);
    expect(parts[0]).toBe(17); // 16.67
    expect(sum(parts)).toBe(100);
  });

  it("accepts decimal weights like percentages", () => {
    const pct = [8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.33, 8.35, 8.35];
    const parts = splitInteger(1_000_000, pct);
    expect(sum(parts)).toBe(1_000_000);
    expect(parts[11]).toBeGreaterThan(parts[0]);
  });

  it("stays exact for very large totals", () => {
    const total = 99_999_999_999_999; // just under 10^14 paisa
    expect(sum(splitInteger(total, [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8]))).toBe(total);
  });

  it("zero total: all zero", () => {
    expect(splitInteger(0, EVEN_WEIGHTS)).toEqual(Array(12).fill(0));
  });

  it("refuses bad weights or totals", () => {
    expect(() => splitInteger(10, Array(12).fill(0))).toThrow();
    expect(() => splitInteger(10, [1, 1])).toThrow();
    expect(() => splitInteger(10, [-1, ...Array(11).fill(1)])).toThrow();
    expect(() => splitInteger(1.5, EVEN_WEIGHTS)).toThrow();
  });
});

describe("splitTarget", () => {
  it("splits value in paisa and units separately; months add up exactly", () => {
    const months = splitTarget({ annualValue: "100000.01", annualQty: 25, weights: EVEN_WEIGHTS });
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: 1, value: "8333.34", qty: 3 });
    expect(months[11]).toEqual({ month: 12, value: "8333.33", qty: 2 });
    expect(sumMoney(months.map((m) => m.value))).toBe("100000.01");
    expect(sum(months.map((m) => m.qty ?? 0))).toBe(25);
  });

  it("value-only target: qty is null", () => {
    const months = splitTarget({ annualValue: "12", annualQty: null, weights: EVEN_WEIGHTS });
    expect(months.every((m) => m.qty === null && m.value === "1.00")).toBe(true);
  });
});

describe("helpers", () => {
  it("isEven", () => {
    expect(isEven(EVEN_WEIGHTS)).toBe(true);
    expect(isEven([2, ...Array(11).fill(1)])).toBe(false);
    expect(isEven(Array(12).fill(0))).toBe(false);
  });

  it("achievementPct: one decimal, null on zero target", () => {
    expect(achievementPct("50", "200")).toBe(25);
    expect(achievementPct("1", "3")).toBe(33.3);
    expect(achievementPct("250.00", "200.00")).toBe(125);
    expect(achievementPct("5", "0")).toBeNull();
  });
});
