import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.fn();
vi.mock("@/lib/db", () => ({
  db: { territoryAssignment: { findMany } },
  unscopedDb: {},
}));

const { getTerritoryAt } = await import("./service");
const { effectiveOn, rangeStatus } = await import("./effective");

const node = (code: string) => ({
  id: `id-${code}`,
  type: "TERRITORY",
  code,
  name: `Territory ${code}`,
  deletedAt: null,
});
const row = (code: string, start: string, end: string | null) => ({
  id: `row-${code}`,
  startDate: new Date(`${start}T00:00:00.000Z`),
  endDate: end ? new Date(`${end}T00:00:00.000Z`) : null,
  territory: node(code),
});

/** Dhaka is UTC+6: an instant at local Dhaka time. */
const dhaka = (local: string) => new Date(`${local}+06:00`);

describe("getTerritoryAt", () => {
  beforeEach(() => {
    // T1 from Jan 1, transferred to T2 on Mar 1 (T1 closed on Mar 1, T2 opens Mar 1).
    findMany.mockResolvedValue([
      row("T1", "2026-01-01", "2026-03-01"),
      row("T2", "2026-03-01", null),
    ]);
  });

  it("queries only the user's territory rows", async () => {
    await getTerritoryAt("u1", dhaka("2026-02-01T10:00:00"));
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u1" } }));
  });

  it("returns null before the first assignment", async () => {
    expect(await getTerritoryAt("u1", dhaka("2025-12-31T23:59:59"))).toBeNull();
  });

  it("includes the start day", async () => {
    expect((await getTerritoryAt("u1", dhaka("2026-01-01T00:00:00")))?.code).toBe("T1");
  });

  it("excludes the end day: on the transfer day the new territory applies", async () => {
    expect((await getTerritoryAt("u1", dhaka("2026-02-28T23:59:59")))?.code).toBe("T1");
    expect((await getTerritoryAt("u1", dhaka("2026-03-01T00:00:00")))?.code).toBe("T2");
  });

  it("uses the Dhaka calendar day, not the UTC day", async () => {
    // 2026-03-01 01:00 in Dhaka is still 2026-02-28 in UTC.
    const at = dhaka("2026-03-01T01:00:00");
    expect(at.toISOString().slice(0, 10)).toBe("2026-02-28");
    expect((await getTerritoryAt("u1", at))?.code).toBe("T2");
  });

  it("keeps an open-ended assignment active", async () => {
    expect(await getTerritoryAt("u1", dhaka("2030-06-15T12:00:00"))).toEqual({
      id: "id-T2",
      code: "T2",
      name: "Territory T2",
    });
  });

  it("returns null in a gap after an ended assignment", async () => {
    findMany.mockResolvedValue([row("T1", "2026-01-01", "2026-03-01")]);
    expect(await getTerritoryAt("u1", dhaka("2026-03-01T09:00:00"))).toBeNull();
  });

  it("returns null when the user has no assignments", async () => {
    findMany.mockResolvedValue([]);
    expect(await getTerritoryAt("u1", new Date())).toBeNull();
  });
});

describe("effective-dating helpers", () => {
  const rows = [
    { startDate: "2026-01-01", endDate: "2026-03-01" },
    { startDate: "2026-03-01", endDate: null },
  ];

  it("picks the row active on a day", () => {
    expect(effectiveOn(rows, "2026-02-28")).toBe(rows[0]);
    expect(effectiveOn(rows, "2026-03-01")).toBe(rows[1]);
  });

  it("labels past, current and upcoming rows", () => {
    expect(rangeStatus(rows[0], "2026-03-01")).toBe("PAST");
    expect(rangeStatus(rows[1], "2026-03-01")).toBe("CURRENT");
    expect(rangeStatus(rows[1], "2026-02-01")).toBe("UPCOMING");
  });
});
