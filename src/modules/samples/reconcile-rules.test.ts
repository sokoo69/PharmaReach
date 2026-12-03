import { describe, expect, it } from "vitest";
import {
  checkCount,
  doctorAlertThreshold,
  isDoctorExcess,
  isStockMismatch,
  totalMismatch,
} from "./reconcile-rules";

describe("checkCount", () => {
  const held = new Map([
    ["b1", 10],
    ["b2", 4],
  ]);
  it("accepts a count of every held batch", () => {
    expect(
      checkCount(held, [
        { batchId: "b1", counted: 9 },
        { batchId: "b2", counted: 4 },
      ]),
    ).toEqual({ ok: true });
  });
  it("refuses a missing batch", () => {
    expect(checkCount(held, [{ batchId: "b1", counted: 9 }])).toMatchObject({
      reason: "count_incomplete",
      batchId: "b2",
    });
  });
  it("refuses a batch the MPO does not hold", () => {
    expect(
      checkCount(held, [
        { batchId: "b1", counted: 1 },
        { batchId: "b2", counted: 1 },
        { batchId: "b9", counted: 1 },
      ]),
    ).toMatchObject({ reason: "unknown_batch", batchId: "b9" });
  });
});

describe("mismatch", () => {
  const lines = [
    { batchId: "b1", systemQty: 10, countedQty: 7 },
    { batchId: "b2", systemQty: 4, countedQty: 7 },
  ];
  it("adds differences in both directions", () => {
    expect(totalMismatch(lines)).toBe(6);
    expect(isStockMismatch(lines, 6)).toBe(true);
    expect(isStockMismatch(lines, 7)).toBe(false);
  });
});

describe("doctor excess", () => {
  it("alerts at the share of the limit, rounded up", () => {
    expect(doctorAlertThreshold(10, 80)).toBe(8);
    expect(doctorAlertThreshold(5, 50)).toBe(3);
    expect(isDoctorExcess(7, 10, 80)).toBe(false);
    expect(isDoctorExcess(8, 10, 80)).toBe(true);
  });
  it("never alerts when samples are switched off", () => {
    expect(isDoctorExcess(0, 0, 80)).toBe(false);
  });
});
