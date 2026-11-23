import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {}, unscopedDb: {} }));
const { inScope, territoriesUnder, territoryWhere } = await import("./scope");

// Z1 > R1 > A1 > {T1 > M1, T2}; Z1 > R2 > A2 > T3
const nodes = [
  { id: "Z1", parentId: null, type: "ZONE" },
  { id: "R1", parentId: "Z1", type: "REGION" },
  { id: "R2", parentId: "Z1", type: "REGION" },
  { id: "A1", parentId: "R1", type: "AREA" },
  { id: "A2", parentId: "R2", type: "AREA" },
  { id: "T1", parentId: "A1", type: "TERRITORY" },
  { id: "T2", parentId: "A1", type: "TERRITORY" },
  { id: "T3", parentId: "A2", type: "TERRITORY" },
  { id: "M1", parentId: "T1", type: "MARKET" },
] as const;

describe("territoriesUnder", () => {
  it("returns only territories below an area", () => {
    expect(territoriesUnder(nodes, ["A1"]).sort()).toEqual(["T1", "T2"]);
  });
  it("walks the whole subtree of a zone", () => {
    expect(territoriesUnder(nodes, ["Z1"]).sort()).toEqual(["T1", "T2", "T3"]);
  });
  it("merges several roots without duplicates", () => {
    expect(territoriesUnder(nodes, ["A1", "R1", "A2"]).sort()).toEqual(["T1", "T2", "T3"]);
  });
  it("ignores unknown (deleted) roots", () => {
    expect(territoriesUnder(nodes, ["gone"])).toEqual([]);
  });
});

describe("scope helpers", () => {
  it("limits queries to the scope's territories", () => {
    expect(territoryWhere({ all: true })).toEqual({});
    expect(territoryWhere({ all: false, territoryIds: [] })).toEqual({ territoryId: { in: [] } });
    expect(inScope({ all: false, territoryIds: ["T1"] }, "T2")).toBe(false);
    expect(inScope({ all: true }, "T2")).toBe(true);
  });
});
