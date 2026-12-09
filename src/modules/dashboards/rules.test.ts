import { describe, expect, it } from "vitest";
import { paisaToTaka } from "@/lib/money";
import { isUnder, kpis, pathTo, pct, personStatus } from "./rules";

const row = (o: Partial<Parameters<typeof kpis>[0][number]>) => ({
  planned: 0,
  plannedDone: 0,
  calls: 0,
  valid: 0,
  unplanned: 0,
  orders: 0,
  orderPaisa: BigInt(0),
  status: "NOT_STARTED" as const,
  ...o,
});

describe("pct", () => {
  it("rounds to one decimal and is null without a base", () => {
    expect(pct(2, 3)).toBe(66.7);
    expect(pct(0, 0)).toBeNull();
  });
});

describe("personStatus", () => {
  it("open visit wins, then calls, then leave", () => {
    expect(personStatus({ onLeave: true, calls: 2, openVisit: true })).toBe("IN_VISIT");
    expect(personStatus({ onLeave: true, calls: 1, openVisit: false })).toBe("ACTIVE");
    expect(personStatus({ onLeave: true, calls: 0, openVisit: false })).toBe("ON_LEAVE");
    expect(personStatus({ onLeave: false, calls: 0, openVisit: false })).toBe("NOT_STARTED");
  });
});

describe("kpis", () => {
  it("adds up the team", () => {
    const k = kpis([
      row({
        planned: 8,
        plannedDone: 6,
        calls: 9,
        valid: 8,
        unplanned: 3,
        status: "ACTIVE",
        orders: 2,
        orderPaisa: BigInt(150050),
      }),
      row({ planned: 4, plannedDone: 0, calls: 0, status: "ON_LEAVE" }),
      row({
        planned: 6,
        plannedDone: 2,
        calls: 3,
        valid: 1,
        unplanned: 1,
        status: "IN_VISIT",
        orders: 1,
        orderPaisa: BigInt(99),
      }),
      row({}),
    ]);
    expect(k).toMatchObject({
      people: 4,
      active: 2,
      onLeave: 1,
      notStarted: 1,
      planned: 18,
      plannedDone: 8,
      calls: 12,
      valid: 9,
      unplanned: 4,
      planPct: 44.4,
      validPct: 75,
      avgCalls: 6,
      ordersToday: 3,
      orderValueToday: "1501.49",
    });
  });

  it("empty team has no ratios", () => {
    expect(kpis([])).toMatchObject({
      people: 0,
      planPct: null,
      validPct: null,
      avgCalls: null,
      orderValueToday: "0.00",
    });
  });
});

describe("paisaToTaka", () => {
  it("formats paisa", () => {
    expect(paisaToTaka(BigInt(5))).toBe("0.05");
    expect(paisaToTaka(BigInt(-12345))).toBe("-123.45");
  });
});

describe("tree helpers", () => {
  const nodes = [
    { id: "z", parentId: null },
    { id: "r", parentId: "z" },
    { id: "a", parentId: "r" },
    { id: "a2", parentId: "r" },
    { id: "x", parentId: "y" },
    { id: "y", parentId: "x" },
  ];
  it("pathTo lists the ancestors root first", () => {
    expect(pathTo(nodes, "a").map((n) => n.id)).toEqual(["z", "r", "a"]);
    expect(pathTo(nodes, "missing")).toEqual([]);
    expect(pathTo(nodes, "x").map((n) => n.id)).toEqual(["y", "x"]);
  });
  it("isUnder checks the managed roots", () => {
    expect(isUnder(nodes, "a", ["r"])).toBe(true);
    expect(isUnder(nodes, "r", ["r"])).toBe(true);
    expect(isUnder(nodes, "z", ["r"])).toBe(false);
    expect(isUnder(nodes, "a2", ["a"])).toBe(false);
  });
});
