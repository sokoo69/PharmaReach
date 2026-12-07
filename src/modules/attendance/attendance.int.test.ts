/**
 * Attendance and leave against the real database (npm run test:int). Headlines: the first check-in
 * of the day is the attendance (an earlier offline one moves it), statuses come out right in the
 * daily table and month, and leave is decided only by someone in scope, never by the requester.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { checkInSchema } from "@/modules/dcr/schema";
import { checkIn, checkOut } from "@/modules/dcr/service";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { leaveInputSchema, leaveListQuerySchema } from "@/modules/leave/schema";
import { cancelLeave, createLeave, decideLeave, listLeaves } from "@/modules/leave/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { weekdayOf } from "./rules";
import { dailyAttendance, monthlyAttendance } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, other: SessionUser, am: SessionUser, hr: SessionUser;
let doctorId = "",
  otherDoctorId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
/** Dhaka hh:mm on `day` as an instant (UTC+6). */
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+06:00`);
/** A full visit (check-in then out) at a given time. */
const visit = async (who: SessionUser, when: Date) =>
  inTenant(async () => {
    const v = await checkIn(
      who,
      checkInSchema.parse({
        clientUuid: randomUUID(),
        doctorId: who.id === other.id ? otherDoctorId : doctorId,
        ...CHAMBER,
        accuracyM: 10,
      }),
      meta,
      when,
    );
    await checkOut(
      who,
      v.id,
      { ...CHAMBER, accuracyM: 10 },
      meta,
      new Date(when.getTime() + 60_000),
    );
    return v;
  });
/** A recent working day (not Friday, the default weekly off), `back` days ago or more. */
const workday = (back: number) => {
  let d = addDays(today, -back);
  while (weekdayOf(d) === "FRI") d = addDays(d, -1);
  return d;
};

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Attendance test", slug: `attendance-${Date.now()}` },
    })
  ).id;
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = { id: someone.id, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
  await inTenant(async () => {
    const node = (type: string, code: string, parentId?: string) =>
      createOrgNode(
        admin,
        orgNodeCreateSchema.parse({ type, code, name: `Unit ${code}`, parentId }),
        meta,
      );
    const z = await node("ZONE", "Z");
    const r = await node("REGION", "R", z.id);
    const a1 = (await node("AREA", "A1", r.id)).id;
    const a2 = (await node("AREA", "A2", r.id)).id;
    const t1 = (await node("TERRITORY", "T1", a1)).id;
    const t2 = (await node("TERRITORY", "T2", a2)).id;
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88014${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    const ids = {
      mpo: await person("Rahim MPO"),
      other: await person("Karim MPO"),
      am: await person("Area Manager"),
      hr: await person("HR"),
    };
    const start = addDays(today, -40);
    await assign(admin, ids.mpo, { kind: "TERRITORY", nodeId: t1, startDate: start }, meta);
    await assign(admin, ids.other, { kind: "TERRITORY", nodeId: t2, startDate: start }, meta);
    await assign(admin, ids.am, { kind: "MANAGER", nodeId: a1, startDate: start }, meta);
    mpo = asRole(ids.mpo, "MPO");
    other = asRole(ids.other, "MPO");
    am = asRole(ids.am, "AREA_MANAGER");
    hr = asRole(ids.hr, "ACCOUNTS_HR");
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
    doctorId = await doctor("Dr Alpha", t1);
    otherDoctorId = await doctor("Dr Beta", t2);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "attendance",
    "leaveRequest",
    "dcr",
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

describe("attendance", () => {
  it("takes the first check-in of the day; an earlier offline one moves it", async () => {
    const day = workday(2);
    await visit(mpo, at(day, "10:30"));
    await visit(mpo, at(day, "12:00"));
    let row = await inTenant(() =>
      db.attendance.findFirstOrThrow({ where: { userId: mpo.id, day: dayToDate(day) } }),
    );
    expect(row.firstCheckInAt.toISOString()).toBe(at(day, "10:30").toISOString());
    // Synced later from the phone queue: a 09:15 visit.
    await visit(mpo, at(day, "09:15"));
    row = await inTenant(() =>
      db.attendance.findFirstOrThrow({ where: { userId: mpo.id, day: dayToDate(day) } }),
    );
    expect(row.firstCheckInAt.toISOString()).toBe(at(day, "09:15").toISOString());
    expect(
      await inTenant(() => db.attendance.count({ where: { userId: mpo.id, day: dayToDate(day) } })),
    ).toBe(1);

    const daily = await inTenant(() => dailyAttendance(hr, day));
    const mine = daily.rows.find((r) => r.id === mpo.id)!;
    expect([mine.status, mine.visits]).toEqual(["PRESENT", 3]);
    expect(daily.rows.find((r) => r.id === other.id)?.status).toBe("ABSENT");
  });

  it("marks late after the company time, and scopes the table", async () => {
    const day = workday(3);
    await visit(other, at(day, "10:05"));
    const forHr = await inTenant(() => dailyAttendance(hr, day));
    expect(forHr.rows.find((r) => r.id === other.id)?.status).toBe("LATE");
    // The Area Manager of A1 sees only Rahim (T1), not Karim (T2).
    expect((await inTenant(() => dailyAttendance(am, day))).rows.map((r) => r.id)).toEqual([
      mpo.id,
    ]);
  });
});

describe("leave", () => {
  it("files, refuses overlap, and lets only someone in scope decide", async () => {
    const start = addDays(today, 10);
    const req = (s: string, e: string) =>
      inTenant(() =>
        createLeave(
          mpo,
          leaveInputSchema.parse({ type: "CASUAL", startDate: s, endDate: e, reason: "Family" }),
          meta,
        ),
      );
    const l = await req(start, addDays(start, 2));
    expect(l.status).toBe("PENDING");
    expect(await reasonOf(req(addDays(start, 2), addDays(start, 4)))).toBe("overlap");

    const decide = (who: SessionUser, id: string) =>
      inTenant(() => decideLeave(who, id, { decision: "APPROVE", note: null }, meta));
    // Karim's own scope does not cover Rahim; nobody decides their own.
    expect(await reasonOf(decide(other, l.id))).toBe("NOT_FOUND");
    const own = await inTenant(() =>
      createLeave(
        hr,
        leaveInputSchema.parse({
          type: "SICK",
          startDate: addDays(today, 20),
          endDate: addDays(today, 20),
          reason: "Doctor",
        }),
        meta,
      ),
    ).catch(() => null);
    if (own) expect(await reasonOf(decide(hr, own.id))).toBe("own_request");

    expect((await decide(am, l.id)).status).toBe("APPROVED");
    expect(await reasonOf(decide(hr, l.id))).toBe("wrong_status");

    // Approved, not started: the requester may still cancel it.
    expect((await inTenant(() => cancelLeave(mpo, l.id, meta))).status).toBe("CANCELLED");

    const q = leaveListQuerySchema.parse({});
    expect((await inTenant(() => listLeaves(am, q, true))).items.map((i) => i.user.id)).toContain(
      mpo.id,
    );
    expect((await inTenant(() => listLeaves(other, q, false))).total).toBe(0);
  });

  it("shows approved leave in the day table and month", async () => {
    const day = workday(5);
    const l = await inTenant(() =>
      createLeave(
        other,
        leaveInputSchema.parse({ type: "SICK", startDate: day, endDate: day, reason: "Fever" }),
        meta,
      ),
    );
    await inTenant(() => decideLeave(hr, l.id, { decision: "APPROVE", note: "Get well" }, meta));
    const row = (await inTenant(() => dailyAttendance(hr, day))).rows.find(
      (r) => r.id === other.id,
    )!;
    expect([row.status, row.leaveType]).toEqual(["ON_LEAVE", "SICK"]);

    const month = day.slice(0, 7);
    const m = await inTenant(() => monthlyAttendance(other, month, other.id));
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0].days[m.days.indexOf(day)]).toBe("ON_LEAVE");
    expect(m.rows[0].counts.ON_LEAVE).toBe(1);
    expect(await reasonOf(inTenant(() => monthlyAttendance(other, month, mpo.id)))).toBe(
      "NOT_FOUND",
    );
  });
});
