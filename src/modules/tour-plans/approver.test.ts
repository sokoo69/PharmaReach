import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {}, unscopedDb: {} }));
vi.mock("@/modules/assignments/service", () => ({ getTerritoryAt: vi.fn() }));
const { resolveApprover } = await import("./approver");

// Z > R > {A1 > {T1, T2}, A2 > T3}
const nodes = [
  { id: "Z", parentId: null },
  { id: "R", parentId: "Z" },
  { id: "A1", parentId: "R" },
  { id: "A2", parentId: "R" },
  { id: "T1", parentId: "A1" },
  { id: "T2", parentId: "A1" },
  { id: "T3", parentId: "A2" },
];
const seat = (nodeId: string, managerId: string, startDate = "2026-01-01") => ({
  nodeId,
  managerId,
  startDate,
});
const managers = [seat("A1", "am1"), seat("R", "rm"), seat("Z", "zm")];

describe("resolveApprover", () => {
  it("sends an MPO's plan to the Area Manager of their territory's area", () => {
    expect(resolveApprover({ nodes, ownerNodeId: "T1", ownerId: "mpo", managers })).toEqual({
      managerId: "am1",
      nodeId: "A1",
    });
  });

  it("sends an Area Manager's plan to the Regional Manager", () => {
    expect(resolveApprover({ nodes, ownerNodeId: "A1", ownerId: "am1", managers })?.managerId).toBe(
      "rm",
    );
  });

  it("escalates past a vacant area to the region", () => {
    expect(resolveApprover({ nodes, ownerNodeId: "T3", ownerId: "mpo", managers })).toEqual({
      managerId: "rm",
      nodeId: "R",
    });
  });

  it("never picks the owner, even if they also hold the seat above", () => {
    const withSelf = [seat("A1", "mpo"), ...managers.filter((m) => m.nodeId !== "A1")];
    expect(
      resolveApprover({ nodes, ownerNodeId: "T1", ownerId: "mpo", managers: withSelf })?.managerId,
    ).toBe("rm");
  });

  it("prefers the longest-serving manager when a unit has two", () => {
    const two = [seat("A1", "new", "2026-06-01"), seat("A1", "old", "2025-01-01")];
    expect(
      resolveApprover({ nodes, ownerNodeId: "T2", ownerId: "mpo", managers: two })?.managerId,
    ).toBe("old");
  });

  it("returns null when nobody above is assigned", () => {
    expect(resolveApprover({ nodes, ownerNodeId: "R", ownerId: "rm", managers: [] })).toBeNull();
    expect(resolveApprover({ nodes, ownerNodeId: "unknown", ownerId: "x", managers })).toBeNull();
  });
});
