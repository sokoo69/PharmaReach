import { describe, expect, it } from "vitest";
import {
  batchAvailable,
  batchOut,
  checkAllocation,
  isExpired,
  isNearExpiry,
  mpoStock,
  type LedgerEntry,
} from "./rules";

const L = (type: LedgerEntry["type"], qty: number): LedgerEntry => ({ type, qty });

describe("stock arithmetic", () => {
  const ledger = [
    L("ALLOCATE", 100),
    L("ISSUE", -30),
    L("RETURN", -20),
    L("ADJUST", -5),
    L("ALLOCATE", 40),
  ];
  it("MPO stock is the sum of signed movements", () => {
    expect(mpoStock(ledger)).toBe(85);
  });
  it("central stock counts allocations out and returns back in, not issues", () => {
    expect(batchOut(ledger)).toBe(120); // 100 + 40 allocated − 20 returned
    expect(batchAvailable(500, ledger)).toBe(380);
  });
  it("an empty ledger leaves everything available", () => {
    expect(batchAvailable(50, [])).toBe(50);
    expect(mpoStock([])).toBe(0);
  });
});

describe("expiry", () => {
  it("treats the expiry day itself as expired, and flags 60 days ahead", () => {
    expect(isExpired("2026-12-03", "2026-12-03")).toBe(true);
    expect(isExpired("2026-12-04", "2026-12-03")).toBe(false);
    expect(isNearExpiry("2027-02-01", "2026-12-03")).toBe(true);
    expect(isNearExpiry("2027-02-02", "2026-12-03")).toBe(false);
    expect(isNearExpiry("2026-12-01", "2026-12-03")).toBe(false); // already expired
  });
});

describe("checkAllocation", () => {
  const base = {
    qty: 10,
    month: "2026-12",
    openMonths: ["2026-12", "2027-01", "2027-02"],
    expiry: "2027-06-30",
    today: "2026-12-03",
    available: 10,
  };
  it("allows exactly what is available", () => {
    expect(checkAllocation(base)).toEqual({ ok: true });
  });
  it.each([
    [{ qty: 11 }, "insufficient_stock"],
    [{ expiry: "2026-12-03" }, "batch_expired"],
    [{ month: "2026-11" }, "month_closed"],
    [{ month: "2027-03" }, "month_closed"],
  ] as const)("rejects %o as %s", (over, reason) => {
    expect(checkAllocation({ ...base, ...over })).toEqual({ ok: false, reason });
  });
});
