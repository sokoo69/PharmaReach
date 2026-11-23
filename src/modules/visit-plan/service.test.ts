import { beforeEach, describe, expect, it, vi } from "vitest";

const doctorFindMany = vi.fn();
const getTerritoryAt = vi.fn();
const getTerritoryScope = vi.fn();
const countDoctorVisits = vi.fn();

vi.mock("@/lib/db", () => ({ db: { doctor: { findMany: doctorFindMany } }, unscopedDb: {} }));
vi.mock("@/modules/assignments/service", () => ({ getTerritoryAt }));
vi.mock("@/modules/assignments/scope", async (orig) => ({
  ...(await orig<typeof import("@/modules/assignments/scope")>()),
  getTerritoryScope,
}));
vi.mock("@/modules/settings/service", () => ({
  getCompanySettings: async () => ({
    gpsRadiusM: 100,
    photoProofRequired: false,
    visitsPerMonth: { A: 4, B: 2, C: 0 },
    sampleLimitPerDoctorPerMonth: 10,
  }),
}));
vi.mock("./visit-counts", () => ({ countDoctorVisits }));

const { getVisitPlan, getUpcomingOccasions } = await import("./service");

/** 2026-11-20 10:00 in Dhaka. */
const NOW = new Date("2026-11-20T10:00:00+06:00");
const T1 = { id: "t1", code: "T1", name: "Dhanmondi" };

describe("getVisitPlan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTerritoryAt.mockResolvedValue(T1);
    doctorFindMany.mockResolvedValue([
      { id: "a", name: "Dr A", doctorClass: "A", specialty: "Medicine" },
      { id: "b", name: "Dr B", doctorClass: "B", specialty: "Cardiology" },
      { id: "c", name: "Dr C", doctorClass: "C", specialty: "ENT" },
    ]);
    countDoctorVisits.mockResolvedValue(new Map([["b", 2]]));
  });

  it("returns an empty plan when the MPO holds no territory today", async () => {
    getTerritoryAt.mockResolvedValue(null);
    expect(await getVisitPlan("mpo1", NOW)).toEqual({
      month: "2026-11",
      territory: null,
      rows: [],
      completed: 0,
    });
    expect(doctorFindMany).not.toHaveBeenCalled();
  });

  it("uses the territory held today and only active doctors in it", async () => {
    await getVisitPlan("mpo1", NOW);
    expect(getTerritoryAt).toHaveBeenCalledWith("mpo1", NOW);
    expect(doctorFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { territoryId: "t1", deletedAt: null } }),
    );
  });

  it("counts this MPO's visits for this Dhaka month", async () => {
    await getVisitPlan("mpo1", NOW);
    expect(countDoctorVisits).toHaveBeenCalledWith("mpo1", ["a", "b", "c"], {
      from: "2026-11-01",
      to: "2026-12-01",
    });
  });

  it("applies the company frequency: A overdue, B complete, C needs no visits", async () => {
    const plan = await getVisitPlan("mpo1", NOW);
    expect(plan.territory).toEqual(T1);
    expect(plan.rows.map((r) => [r.doctorId, r.status, r.done, r.required])).toEqual([
      ["a", "OVERDUE", 0, 4],
    ]);
    expect(plan.completed).toBe(1);
  });

  it("uses the Dhaka month at a UTC month boundary", async () => {
    // 2026-12-01 02:00 in Dhaka is still November in UTC.
    const plan = await getVisitPlan("mpo1", new Date("2026-12-01T02:00:00+06:00"));
    expect(plan.month).toBe("2026-12");
  });
});

describe("getUpcomingOccasions", () => {
  it("limits doctors to the user's scope and maps dates to Dhaka days", async () => {
    getTerritoryScope.mockResolvedValue({ all: false, territoryIds: ["t1"] });
    doctorFindMany.mockResolvedValue([
      {
        id: "x",
        name: "Dr X",
        birthday: new Date("1970-11-22T00:00:00Z"),
        anniversary: null,
        territory: { code: "T1" },
      },
    ]);
    const user = { id: "u1", tenantId: "tn", permissions: [] } as never;
    const list = await getUpcomingOccasions(user, new Date("2026-11-20T10:00:00+06:00"));
    expect(doctorFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ deletedAt: null, territoryId: { in: ["t1"] } }),
      }),
    );
    expect(list).toEqual([
      {
        doctorId: "x",
        name: "Dr X",
        territoryCode: "T1",
        kind: "BIRTHDAY",
        date: "2026-11-22",
        years: 56,
      },
    ]);
  });
});
