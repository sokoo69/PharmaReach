import { describe, expect, it } from "vitest";
import { haversineMeters } from "@/lib/geo";
import {
  calcExpense,
  checkSubmit,
  summarize,
  type ExpenseRates,
  type RouteStop,
  type SummaryGroup,
} from "./rules";

const rates: ExpenseRates = {
  daHeadquarter: "300",
  daOutstation: "500",
  outstationKm: 40,
  taPerKm: "4.50",
  maxKmPerDay: 150,
};

// One degree of latitude ≈ 111.195 km; 0.009° ≈ 1.0008 km.
const at = (h: number) => `2026-12-07T0${h}:00:00.000Z`;
const stop = (lat: number, h: number): RouteStop => ({ lat, lng: 90.4, at: at(h) });

describe("calcExpense", () => {
  it("no visits: nothing is paid", () => {
    const c = calcExpense([], rates);
    expect(c).toMatchObject({ visits: 0, km: "0.0", da: "0.00", ta: "0.00", total: "0.00" });
    expect(c.legs).toEqual([]);
  });

  it("one visit: headquarter DA, no travel", () => {
    const c = calcExpense([stop(23.7, 3)], rates);
    expect(c).toMatchObject({ visits: 1, km: "0.0", outstation: false, da: "300.00", ta: "0.00" });
  });

  it("sums km between consecutive check-ins and pays TA per km", () => {
    // 23.700 → 23.709 → 23.727: legs ~1.0 km and ~2.0 km, ~3.0 km in all.
    const c = calcExpense([stop(23.7, 1), stop(23.709, 2), stop(23.727, 3)], rates);
    expect(c.legs).toEqual(["1.0", "2.0"]);
    expect(c.km).toBe("3.0");
    expect(c.ta).toBe("13.50"); // 3.0 km × 4.50
    expect(c.total).toBe("313.50");
  });

  it("orders stops by check-in time, not input order", () => {
    const inOrder = calcExpense([stop(23.7, 1), stop(23.8, 2), stop(23.7, 3)], rates);
    const shuffled = calcExpense([stop(23.7, 3), stop(23.7, 1), stop(23.8, 2)], rates);
    expect(shuffled).toEqual(inOrder);
    // There and back: about 2 × 11.1 km, not 0.
    expect(inOrder.km).toBe("22.2");
  });

  it("rounds the total once, from exact leg lengths", () => {
    const stops = [stop(23.7, 1), stop(23.70045, 2), stop(23.7009, 3)]; // two legs of ~50 m
    const c = calcExpense(stops, rates);
    expect(c.legs).toEqual(["0.1", "0.1"]); // each 0.05 km rounds up on its own
    expect(c.km).toBe("0.1"); // but 0.1 km in all
  });

  it("outstation DA from outstationKm on; 0 turns it off", () => {
    const far = [stop(23.7, 1), stop(24.06, 2)]; // ~40.0 km
    const m = haversineMeters(far[0], far[1]);
    expect(m).toBeGreaterThan(40_000);
    expect(calcExpense(far, rates)).toMatchObject({ outstation: true, da: "500.00" });
    expect(calcExpense(far, { ...rates, outstationKm: 41 })).toMatchObject({ outstation: false });
    expect(calcExpense(far, { ...rates, outstationKm: 0 })).toMatchObject({ da: "300.00" });
  });

  it("caps paid km at maxKmPerDay; 0 = no cap", () => {
    const long = [stop(23.0, 1), stop(24.8, 2)]; // ~200 km
    const c = calcExpense(long, rates);
    expect(c).toMatchObject({ capped: true, km: "150.0", ta: "675.00", outstation: true });
    expect(Number(c.routeKm)).toBeGreaterThan(199);
    const free = calcExpense(long, { ...rates, maxKmPerDay: 0 });
    expect(free.capped).toBe(false);
    expect(free.km).toBe(free.routeKm);
  });

  it("money is exact in paisa (no float drift)", () => {
    // 0.1 km × 0.10 = 0.01; float math would give 0.010000000000000002.
    const c = calcExpense([stop(23.7, 1), stop(23.7009, 2)], { ...rates, taPerKm: "0.10" });
    expect(c.ta).toBe("0.01");
    // 3 × 0.1 km at 3.33 rounds half up to the paisa: 0.333 → 0.33.
    const d = calcExpense([stop(23.7, 1), stop(23.7027, 2)], { ...rates, taPerKm: "3.33" });
    expect(d.km).toBe("0.3");
    expect(d.ta).toBe("1.00"); // 0.3 × 3.33 = 0.999 → 1.00
  });
});

describe("checkSubmit", () => {
  const base = { day: "2026-12-07", today: "2026-12-07", visits: 2, status: null } as const;
  it("accepts today and the last 7 days", () => {
    expect(checkSubmit(base)).toEqual({ ok: true });
    expect(checkSubmit({ ...base, day: "2026-11-30" })).toEqual({ ok: true });
  });
  it("refuses future, too old, no visits, already approved", () => {
    expect(checkSubmit({ ...base, day: "2026-12-08" })).toMatchObject({ reason: "future_day" });
    expect(checkSubmit({ ...base, day: "2026-11-29" })).toMatchObject({ reason: "too_old" });
    expect(checkSubmit({ ...base, visits: 0 })).toMatchObject({ reason: "no_visits" });
    expect(checkSubmit({ ...base, status: "APPROVED" })).toMatchObject({
      reason: "already_approved",
    });
    expect(checkSubmit({ ...base, status: "REIMBURSED" })).toMatchObject({
      reason: "already_approved",
    });
  });
  it("a submitted or rejected claim may be sent again", () => {
    expect(checkSubmit({ ...base, status: "SUBMITTED" })).toEqual({ ok: true });
    expect(checkSubmit({ ...base, status: "REJECTED" })).toEqual({ ok: true });
  });
});

describe("summarize", () => {
  const g = (
    mpoId: string,
    status: SummaryGroup["status"],
    count: number,
    km: string,
    da: string,
    ta: string,
  ): SummaryGroup => ({
    mpoId,
    status,
    count,
    km,
    da,
    ta,
    total: (Number(da) + Number(ta)).toFixed(2),
  });

  it("adds an MPO's claims by stage, leaving out rejected ones", () => {
    const [a] = summarize([
      g("a", "SUBMITTED", 2, "10.5", "600.00", "42.00"),
      g("a", "APPROVED", 3, "20.3", "900.00", "81.20"),
      g("a", "REIMBURSED", 4, "0.2", "1200.00", "0.80"),
      g("a", "REJECTED", 1, "99.9", "500.00", "399.60"),
    ]);
    expect(a.counts).toEqual({ SUBMITTED: 2, APPROVED: 3, REJECTED: 1, REIMBURSED: 4 });
    expect(a).toMatchObject({
      days: 9,
      km: "31.0",
      da: "2700.00",
      ta: "124.00",
      total: "2824.00",
      pending: "642.00",
      payable: "981.20",
      reimbursed: "1200.80",
    });
  });

  it("keeps MPOs apart and sums money exactly", () => {
    const rows = summarize([
      g("a", "APPROVED", 1, "0.1", "0.10", "0.20"),
      g("b", "APPROVED", 1, "0.1", "0.10", "0.20"),
      g("a", "SUBMITTED", 1, "0.2", "0.10", "0.00"),
    ]);
    expect(rows.map((r) => r.mpoId)).toEqual(["a", "b"]);
    expect(rows[0]).toMatchObject({ total: "0.40", km: "0.3", payable: "0.30", pending: "0.10" });
  });

  it("only rejected claims: nothing claimed", () => {
    const [a] = summarize([g("a", "REJECTED", 2, "5.0", "600.00", "20.00")]);
    expect(a).toMatchObject({ days: 0, km: "0.0", total: "0.00", payable: "0.00" });
    expect(a.counts.REJECTED).toBe(2);
  });
});
