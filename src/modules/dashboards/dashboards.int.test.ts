/**
 * Manager dashboards against the real database and Redis (npm run test:int). Headlines: the live
 * team and its KPIs stay inside the viewer's scope, calls are matched to today's approved plan,
 * the drill-down rolls units up and refuses units outside the viewer's reach, and a check-in
 * publishes a live event.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { subscribeLive, type LiveEvent } from "@/lib/live";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { checkInSchema } from "@/modules/dcr/schema";
import { checkIn, checkOut } from "@/modules/dcr/service";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { drilldown, liveTeam } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, other: SessionUser;
let am: SessionUser, rm: SessionUser, nsm: SessionUser;
const ids: Record<string, string> = {};
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Dashboards test", slug: `dashboards-${Date.now()}` },
    })
  ).id;
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = { id: someone.id, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
  await inTenant(async () => {
    const node = async (type: string, code: string, parentId?: string) =>
      (
        await createOrgNode(
          admin,
          orgNodeCreateSchema.parse({ type, code, name: `Unit ${code}`, parentId }),
          meta,
        )
      ).id;
    ids.z = await node("ZONE", "Z");
    ids.r = await node("REGION", "R", ids.z);
    ids.a1 = await node("AREA", "A1", ids.r);
    ids.a2 = await node("AREA", "A2", ids.r);
    ids.t1 = await node("TERRITORY", "T1", ids.a1);
    ids.t2 = await node("TERRITORY", "T2", ids.a2);
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88015${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    for (const k of ["mpo", "other", "am", "rm", "nsm"]) ids[k] = await person(`Person ${k}`);
    const start = addDays(today, -10);
    await assign(admin, ids.mpo!, { kind: "TERRITORY", nodeId: ids.t1!, startDate: start }, meta);
    await assign(admin, ids.other!, { kind: "TERRITORY", nodeId: ids.t2!, startDate: start }, meta);
    await assign(admin, ids.am!, { kind: "MANAGER", nodeId: ids.a1!, startDate: start }, meta);
    await assign(admin, ids.rm!, { kind: "MANAGER", nodeId: ids.r!, startDate: start }, meta);
    mpo = asRole(ids.mpo!, "MPO");
    other = asRole(ids.other!, "MPO");
    am = asRole(ids.am!, "AREA_MANAGER");
    rm = asRole(ids.rm!, "REGIONAL_MANAGER");
    nsm = asRole(ids.nsm!, "NATIONAL_SALES_MANAGER");
    const doctor = async (name: string, territoryId: string) =>
      (
        await createDoctor(
          admin,
          doctorInputSchema.parse({
            name,
            specialty: "Medicine",
            degree: "MBBS",
            doctorClass: "A",
            territoryId,
            chambers: [{ name: "Chamber", ...CHAMBER }],
          }),
          meta,
        )
      ).id;
    ids.dA = await doctor("Dr Alpha", ids.t1!);
    ids.dG = await doctor("Dr Gamma", ids.t1!);
    ids.dB = await doctor("Dr Beta", ids.t2!);
    // Approved plan for today: two calls for the MPO in T1.
    await db.tourPlan.create({
      data: {
        ownerId: ids.mpo!,
        month: today.slice(0, 7),
        status: "APPROVED",
        items: {
          create: [
            { tenantId, date: dayToDate(today), doctorId: ids.dA! },
            { tenantId, date: dayToDate(today), doctorId: ids.dG! },
          ],
        },
      },
    });
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "attendance",
    "dcr",
    "tourPlanItem",
    "tourPlan",
    "auditLog",
    "doctor",
    "territoryAssignment",
    "managerAssignment",
    "user",
  ] as const) {
    await (unscopedDb[m] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }).deleteMany(
      { where: w },
    );
  }
  for (const type of ["TERRITORY", "AREA", "REGION", "ZONE"] as const)
    await unscopedDb.orgNode.deleteMany({ where: { ...w, type } });
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("manager dashboards", () => {
  it("publishes check-ins and shows the live team in scope only", async () => {
    const events: LiveEvent[] = [];
    const stop = subscribeLive(tenantId, (e) => events.push(e));
    await new Promise((r) => setTimeout(r, 200)); // subscription settles
    const fix = { ...CHAMBER, accuracyM: 10 };
    const open = await inTenant(() =>
      checkIn(
        mpo,
        checkInSchema.parse({ clientUuid: randomUUID(), doctorId: ids.dA, ...fix }),
        meta,
      ),
    );
    await inTenant(async () => {
      const v = await checkIn(
        other,
        checkInSchema.parse({ clientUuid: randomUUID(), doctorId: ids.dB, ...fix }),
        meta,
      );
      await checkOut(other, v.id, fix, meta);
    });
    for (let i = 0; i < 20 && events.length < 3; i++) await new Promise((r) => setTimeout(r, 50));
    stop();
    expect(events.map((e) => [e.type, e.mpoId])).toEqual([
      ["dcr.check_in", mpo.id],
      ["dcr.check_in", other.id],
      ["dcr.check_out", other.id],
    ]);
    expect(events[0]!.dcrId).toBe(open.id);

    const team = await inTenant(() => liveTeam(am));
    expect(team.people.map((p) => p.id)).toEqual([mpo.id]);
    expect(team.people[0]).toMatchObject({
      status: "IN_VISIT",
      planned: 2,
      plannedDone: 1,
      calls: 1,
      unplanned: 0,
    });
    expect(team.kpis).toMatchObject({ people: 1, active: 1, planPct: 50, calls: 1 });
    expect(team.points.map((p) => [p.mpo.id, p.place, p.planned])).toEqual([
      [mpo.id, "Dr Alpha", true],
    ]);

    // Narrowing: inside the manager's reach only.
    expect(await reasonOf(inTenant(() => liveTeam(am, ids.a2)))).toBe("NOT_FOUND");
    const a2 = await inTenant(() => liveTeam(rm, ids.a2));
    expect(a2.node?.code).toBe("A2");
    expect(a2.people.map((p) => [p.id, p.status])).toEqual([[other.id, "ACTIVE"]]);
  });

  it("drills down Zone > Region > Area within the viewer's reach", async () => {
    const top = await inTenant(() => drilldown(nsm));
    expect(top.node).toBeNull();
    expect(top.rows.map((r) => [r.code, r.kpis.calls, r.canDrill])).toEqual([["Z", 2, true]]);
    expect(top.totals).toMatchObject({ people: 2, calls: 2, planned: 2, mtdCalls: 2 });

    const region = await inTenant(() => drilldown(nsm, ids.r));
    expect(region.path.map((p) => p.code)).toEqual(["Z", "R"]);
    expect(
      region.rows.map((r) => [r.code, r.kpis.people, r.kpis.calls, r.kpis.plannedDone]),
    ).toEqual([
      ["A1", 1, 1, 1],
      ["A2", 1, 1, 0],
    ]);

    // A regional manager starts at their region; the breadcrumb starts there too.
    const mine = await inTenant(() => drilldown(rm));
    expect(mine.node?.code).toBe("R");
    expect(mine.path.map((p) => p.code)).toEqual(["R"]);

    // An area manager sees their territories, cannot drill further or climb up.
    const area = await inTenant(() => drilldown(am));
    expect(area.rows.map((r) => [r.code, r.canDrill])).toEqual([["T1", false]]);
    expect(await reasonOf(inTenant(() => drilldown(am, ids.z)))).toBe("NOT_FOUND");
    expect(await reasonOf(inTenant(() => drilldown(am, ids.a2)))).toBe("NOT_FOUND");
  });
});
