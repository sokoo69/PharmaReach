import { describe, expect, it } from "vitest";
import { allocateFefo, canDo, checkApproval } from "./rules";

describe("canDo", () => {
  it("follows the order lifecycle", () => {
    expect(canDo("approve", "PENDING")).toBe(true);
    expect(canDo("approve", "CREDIT_HOLD")).toBe(true);
    expect(canDo("approve", "CONFIRMED")).toBe(false);
    expect(canDo("dispatch", "PENDING")).toBe(false);
    expect(canDo("dispatch", "CONFIRMED")).toBe(true);
    expect(canDo("deliver", "CONFIRMED")).toBe(false);
    expect(canDo("deliver", "DISPATCHED")).toBe(true);
    expect(canDo("reject", "DISPATCHED")).toBe(false);
    expect(canDo("reject", "CONFIRMED")).toBe(true);
  });
});

describe("checkApproval", () => {
  const base = {
    creditLimit: "1000.00",
    due: "400.00",
    openApproved: "300.00",
    canOverride: false,
  };
  it("approves within the limit, counting approved orders not yet in the due", () => {
    expect(checkApproval({ ...base, total: "300.00" })).toEqual({ ok: true, overLimit: false });
  });
  it("refuses over the limit without override", () => {
    expect(checkApproval({ ...base, total: "300.01" })).toEqual({
      ok: false,
      reason: "over_credit_limit",
      available: "300.00",
    });
  });
  it("lets credit managers override", () => {
    expect(checkApproval({ ...base, total: "900.00", canOverride: true })).toEqual({
      ok: true,
      overLimit: true,
    });
  });
});

describe("allocateFefo", () => {
  const today = "2026-12-03";
  const stock = [
    { id: "late", productId: "p", expiry: "2027-09-01", qty: 50 },
    { id: "soon", productId: "p", expiry: "2027-01-01", qty: 10 },
    { id: "expired", productId: "p", expiry: "2026-12-03", qty: 99 },
    { id: "empty", productId: "p", expiry: "2026-12-20", qty: 0 },
    { id: "q1", productId: "q", expiry: "2027-05-01", qty: 5 },
  ];
  it("takes the earliest expiry first and spills into the next batch", () => {
    expect(allocateFefo([{ orderItemId: "i1", productId: "p", qty: 25 }], stock, today)).toEqual({
      ok: true,
      picks: [
        { orderItemId: "i1", stockItemId: "soon", qty: 10 },
        { orderItemId: "i1", stockItemId: "late", qty: 15 },
      ],
    });
  });
  it("never uses expired stock and fails the whole order when a line is short", () => {
    expect(
      allocateFefo(
        [
          { orderItemId: "i1", productId: "p", qty: 61 },
          { orderItemId: "i2", productId: "q", qty: 5 },
        ],
        stock,
        today,
      ),
    ).toEqual({ ok: false, short: [{ productId: "p", need: 61, have: 60 }] });
  });
});
