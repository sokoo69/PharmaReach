import { describe, expect, it } from "vitest";
import {
  canOrder,
  creditView,
  fromPaisa,
  initialStatus,
  lineTotal,
  orderTotal,
  resolveDepot,
  toPaisa,
} from "./rules";

describe("money", () => {
  it("is exact in paisa", () => {
    expect(toPaisa("12.5")).toBe(1250);
    expect(toPaisa("0.05")).toBe(5);
    expect(toPaisa("1200")).toBe(120000);
    expect(fromPaisa(123450)).toBe("1234.50");
    expect(fromPaisa(-5)).toBe("-0.05");
    expect(() => toPaisa("1.234")).toThrow();
  });
  it("totals lines without float drift", () => {
    expect(lineTotal({ price: "0.10", qty: 3 })).toBe("0.30");
    expect(
      orderTotal([
        { price: "12.35", qty: 7 },
        { price: "0.10", qty: 3 },
      ]),
    ).toBe("86.75");
  });
});

describe("credit", () => {
  it("shows what is left and whether the order goes over", () => {
    expect(creditView({ creditLimit: "5000", due: "4200.50", total: "799.50" })).toEqual({
      available: "799.50",
      overLimit: false,
    });
    expect(creditView({ creditLimit: "5000", due: "4200.50", total: "799.51" }).overLimit).toBe(
      true,
    );
    expect(creditView({ creditLimit: "0", due: "100", total: "1" }).available).toBe("-100.00");
    expect(initialStatus(true)).toBe("CREDIT_HOLD");
    expect(initialStatus(false)).toBe("PENDING");
  });
  it("lets only active pharmacies order", () => {
    expect(canOrder("ACTIVE")).toBe(true);
    expect(canOrder("BLOCKED")).toBe(false);
    expect(canOrder("INACTIVE")).toBe(false);
  });
});

describe("resolveDepot", () => {
  const nodes = [
    { id: "Z", parentId: null },
    { id: "R", parentId: "Z" },
    { id: "A1", parentId: "R" },
    { id: "A2", parentId: "R" },
    { id: "T1", parentId: "A1" },
    { id: "T2", parentId: "A2" },
  ];
  it("uses the nearest mapped unit at or above the territory", () => {
    const coverage = new Map([
      ["R", "regional"],
      ["A1", "area-one"],
      ["T2", "own"],
    ]);
    expect(resolveDepot(nodes, coverage, "T1")).toBe("area-one");
    expect(resolveDepot(nodes, coverage, "T2")).toBe("own");
    expect(resolveDepot(nodes, new Map([["R", "regional"]]), "T2")).toBe("regional");
  });
  it("is null when nothing is mapped", () => {
    expect(resolveDepot(nodes, new Map(), "T1")).toBeNull();
  });
});
