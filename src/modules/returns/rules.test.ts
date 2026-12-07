import { describe, expect, it } from "vitest";
import { checkLine, claimAmount, lineAmount, overReturned, restocks } from "./rules";

describe("return rules", () => {
  const today = "2026-12-07";
  it("matches condition to the date", () => {
    expect(checkLine({ condition: "GOOD", expiry: "2027-01-01" }, today).ok).toBe(true);
    expect(checkLine({ condition: "GOOD", expiry: today }, today)).toEqual({
      ok: false,
      reason: "good_but_expired",
    });
    expect(checkLine({ condition: "EXPIRED", expiry: "2027-01-01" }, today)).toEqual({
      ok: false,
      reason: "expired_not_expired",
    });
    expect(checkLine({ condition: "DAMAGED", expiry: "2025-01-01" }, today).ok).toBe(true);
  });
  it("restocks only GOOD goods", () => {
    expect([restocks("GOOD"), restocks("DAMAGED"), restocks("EXPIRED")]).toEqual([
      true,
      false,
      false,
    ]);
  });
  it("sums money exactly", () => {
    expect(lineAmount("3.33", 3)).toBe("9.99");
    expect(
      claimAmount([
        { unitPrice: "0.10", qty: 3 },
        { unitPrice: "0.20", qty: 1 },
      ]),
    ).toBe("0.50");
  });
  it("caps returns at what the order delivered, counting earlier claims", () => {
    const ordered = new Map([["p", 10]]);
    const claimed = new Map([["p", 6]]);
    expect(overReturned(ordered, claimed, [{ productId: "p", qty: 4 }])).toBeNull();
    expect(
      overReturned(ordered, claimed, [
        { productId: "p", qty: 3 },
        { productId: "p", qty: 2 },
      ]),
    ).toEqual({ productId: "p", left: 4 });
    expect(overReturned(ordered, claimed, [{ productId: "x", qty: 1 }])).toEqual({
      productId: "x",
      left: 0,
    });
  });
});
