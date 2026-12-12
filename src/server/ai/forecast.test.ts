import { describe, expect, it } from "vitest";
import { forecastSales } from "./forecast";

const taka = (xs: number[]) => xs.map((x) => BigInt(Math.round(x * 100)));
const numbers = (xs: readonly bigint[]) => xs.map((x) => Number(x) / 100);
/** Averages 1. */
const SEASON = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.2, 1.1, 1, 0.9, 0.8, 0.7];
const seasonal = (months: number, growth = 0) =>
  Array.from({ length: months }, (_, i) => 10_000 * (1 + growth * i) * SEASON[i % 12]!);

describe("forecastSales", () => {
  it("needs three months of sales, not counting months before the first sale", () => {
    expect(forecastSales([])).toBeNull();
    expect(forecastSales(taka([0, 0, 0, 0]))).toBeNull();
    expect(forecastSales(taka([0, 0, 0, 100, 100]))).toBeNull();
    expect(forecastSales(taka([0, 100, 200, 300]))).toEqual({
      next: taka([200, 200, 200]),
      seasonal: false,
      errorPct: null,
    });
  });

  it("is the average of the last three months while there is no season to see", () => {
    const f = forecastSales(taka([500, 100, 100, 100, 100, 100, 130]))!;
    expect(numbers(f.next)).toEqual([110, 110, 110]);
    expect(f.seasonal).toBe(false);
    expect(forecastSales(taka(seasonal(23)))!.seasonal).toBe(false);
  });

  it("follows the season once it has two years", () => {
    const f = forecastSales(taka(seasonal(24)))!;
    expect(f.seasonal).toBe(true);
    const [jan, feb, mar] = numbers(f.next);
    expect(jan).toBeCloseTo(8000, -1);
    expect(feb).toBeCloseTo(9000, -1);
    expect(mar).toBeCloseTo(10000, -1);
    // Starting in another month moves the season with it.
    const later = numbers(forecastSales(taka(seasonal(29)))!.next);
    expect(later[0]).toBeCloseTo(13000, -1);
  });

  it("does not take growth for season", () => {
    const steady = Array.from({ length: 36 }, (_, i) => 10_000 * (1 + 0.02 * i));
    const [next] = numbers(forecastSales(taka(steady))!.next);
    // The level lags one or two months behind a steady rise; the season adds nothing to that.
    expect(next! / steady[35]!).toBeGreaterThan(0.95);
    expect(next! / steady[35]!).toBeLessThan(1.01);
  });

  it("says how far off it was lately", () => {
    expect(forecastSales(taka(Array(12).fill(1000)))!.errorPct).toBe(0);
    expect(forecastSales(taka([100, 100, 100, 100, 100]))!.errorPct).toBeNull();
    const jumpy = forecastSales(taka([100, 300, 100, 300, 100, 300, 100, 300, 100]))!;
    expect(jumpy.errorPct).toBeGreaterThan(30);
  });

  it("stays at zero or above when sales stop or returns exceed them", () => {
    expect(forecastSales(taka([500, 400, 300, 0, 0, 0]))!.next).toEqual(taka([0, 0, 0]));
    expect(forecastSales(taka([500, -900, -100, -50]))!.next).toEqual(taka([0, 0, 0]));
    const gaps = taka(seasonal(36).map((v, i) => (i % 12 === 3 ? 0 : v)));
    expect(numbers(forecastSales(gaps)!.next)[0]).toBeCloseTo(8000, -3);
  });
});
