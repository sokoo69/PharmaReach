import { describe, expect, it } from "vitest";
import { checkAdjust, checkReceive, stockState } from "./rules";

const today = "2026-12-03";

describe("stockState", () => {
  it("classifies by quantity first, then expiry", () => {
    expect(stockState("2027-12-01", 0, today)).toBe("out_of_stock");
    expect(stockState("2026-12-03", 5, today)).toBe("expired");
    expect(stockState("2027-03-03", 5, today)).toBe("near_expiry");
    expect(stockState("2027-03-04", 5, today)).toBe("ok");
  });
});

describe("checkReceive", () => {
  it("accepts a new batch or more of the same batch", () => {
    expect(checkReceive({ qty: 10, expiry: "2027-06-01", today, existing: null })).toEqual({
      ok: true,
    });
    expect(
      checkReceive({
        qty: 10,
        expiry: "2027-06-01",
        today,
        existing: { expiry: "2027-06-01", qty: 5 },
      }),
    ).toEqual({ ok: true });
  });
  it("refuses expired batches and a different expiry for the same batch", () => {
    expect(checkReceive({ qty: 1, expiry: today, today, existing: null })).toMatchObject({
      reason: "batch_expired",
    });
    expect(
      checkReceive({
        qty: 1,
        expiry: "2027-06-02",
        today,
        existing: { expiry: "2027-06-01", qty: 0 },
      }),
    ).toMatchObject({ reason: "expiry_mismatch" });
  });
});

describe("checkAdjust", () => {
  it("never goes below zero", () => {
    expect(checkAdjust(5, -5)).toEqual({ ok: true, next: 0 });
    expect(checkAdjust(5, -6)).toEqual({ ok: false, reason: "below_zero" });
    expect(checkAdjust(5, 3)).toEqual({ ok: true, next: 8 });
  });
});
