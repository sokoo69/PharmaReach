/**
 * Scheduled reminders against the real database (npm run test:int): the right MPO or manager gets
 * them, finished work is not nagged about, and running a job twice reminds once.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dayToDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { runWithTenant } from "@/lib/tenant-context";
import { remindApprovals, remindMissingPlans, remindOccasions } from "./service";

let tenantId = "";
const ids: Record<string, string> = {};
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const START = dayToDate("2026-01-01");
const received = async (userId: string) =>
  (await inTenant(() => db.notification.findMany({ where: { userId } }))).map((n) => ({
    type: n.type,
    params: n.params,
  }));

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({ data: { name: "Reminders", slug: `reminders-${Date.now()}` } })
  ).id;
  await inTenant(async () => {
    const node = async (type: "ZONE" | "REGION" | "AREA" | "TERRITORY", parentId?: string) =>
      (
        await db.orgNode.create({
          data: { type, code: `${type}-${Math.random()}`, name: type, parentId },
          select: { id: true },
        })
      ).id;
    const area = await node("AREA", await node("REGION", await node("ZONE")));
    ids.t1 = await node("TERRITORY", area);
    ids.t2 = await node("TERRITORY", area);
    const role = await db.role.create({ data: { name: "MPO" }, select: { id: true } });
    await db.rolePermission.create({ data: { roleId: role.id, permission: "tourplan:create" } });
    for (const who of ["mpo1", "mpo2", "manager"]) {
      const u = await unscopedDb.user.create({ data: { tenantId, name: who } });
      ids[who] = u.id;
      await db.userRole.create({ data: { userId: u.id, roleId: role.id } });
    }
    await db.territoryAssignment.createMany({
      data: [
        { userId: ids.mpo1, territoryId: ids.t1, startDate: START },
        { userId: ids.mpo2, territoryId: ids.t2, startDate: START },
      ],
    });
    await db.managerAssignment.create({
      data: { managerId: ids.manager, nodeId: area, startDate: START },
    });
  });
});

beforeEach(() => inTenant(() => db.notification.deleteMany({})));

afterAll(async () => {
  if (!tenantId) return;
  const w = { where: { tenantId } };
  await unscopedDb.notification.deleteMany(w);
  await unscopedDb.tourPlan.deleteMany(w);
  await unscopedDb.leaveRequest.deleteMany(w);
  await unscopedDb.doctor.deleteMany(w);
  await unscopedDb.userRole.deleteMany(w);
  await unscopedDb.rolePermission.deleteMany(w);
  await unscopedDb.role.deleteMany(w);
  await unscopedDb.territoryAssignment.deleteMany(w);
  await unscopedDb.managerAssignment.deleteMany(w);
  await unscopedDb.orgNode.updateMany({ ...w, data: { parentId: null } });
  await unscopedDb.orgNode.deleteMany(w);
  await unscopedDb.user.deleteMany(w);
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
  await unscopedDb.$disconnect();
});

describe("scheduled reminders", () => {
  it("tells the MPO of the doctor's territory on the day, once", async () => {
    await inTenant(() =>
      db.doctor.createMany({
        data: [
          { birthday: "1980-12-26", anniversary: "2010-12-27", territoryId: ids.t1, name: "Dr. A" },
          { birthday: "1975-12-27", anniversary: null, territoryId: ids.t2, name: "Dr. B" },
        ].map((d) => ({
          ...d,
          birthday: dayToDate(d.birthday),
          anniversary: d.anniversary ? dayToDate(d.anniversary) : null,
          degree: "MBBS",
          chambers: [],
          specialty: "Medicine",
          doctorClass: "A" as const,
        })),
      }),
    );
    await inTenant(() => remindOccasions("2026-12-26"));
    await inTenant(() => remindOccasions("2026-12-26"));
    expect(await received(ids.mpo1)).toEqual([
      { type: "reminder.doctor_birthday", params: { doctor: "Dr. A" } },
    ]);
    expect(await received(ids.mpo2)).toEqual([]);
  });

  it("gives the manager one count of everything waiting, but not on the day off", async () => {
    await inTenant(async () => {
      await db.tourPlan.create({
        data: {
          ownerId: ids.mpo1,
          month: "2027-01",
          status: "SUBMITTED",
          approverId: ids.manager,
        },
      });
      await db.leaveRequest.create({
        data: {
          userId: ids.mpo2,
          type: "CASUAL",
          startDate: dayToDate("2026-12-28"),
          endDate: dayToDate("2026-12-28"),
          days: 1,
          reason: "family",
        },
      });
    });
    await inTenant(() => remindApprovals("2026-12-25")); // Friday
    expect(await received(ids.manager)).toEqual([]);
    await inTenant(() => remindApprovals("2026-12-26"));
    expect(await received(ids.manager)).toEqual([
      {
        type: "reminder.approvals",
        params: { plans: 1, leaves: 1, expenses: 0, counts: 0, total: 2 },
      },
    ]);
  });

  it("reminds only MPOs whose plan for the month is not in", async () => {
    await inTenant(() => remindMissingPlans("2026-12-28")); // mpo1's January plan is submitted
    expect(await received(ids.mpo1)).toEqual([]);
    expect(await received(ids.mpo2)).toEqual([
      { type: "reminder.plan_missing", params: { month: "2027-01" } },
    ]);
    // A manager without a territory plans no territory.
    expect(await received(ids.manager)).toEqual([]);
  });
});
