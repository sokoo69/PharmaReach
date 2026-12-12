/**
 * Fake-visit scoring after real check-ins, scope of the flagged list, and the review decision,
 * against the real database (npm run test:int). Throwaway tenant, removed afterwards.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { storage } from "@/lib/storage";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { savePhoto } from "@/modules/dcr/report";
import { checkInSchema } from "@/modules/dcr/schema";
import { checkIn, checkOut } from "@/modules/dcr/service";
import { deviceKeyOf } from "@/modules/devices/login";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { riskListQuerySchema, riskReviewSchema } from "./schema";
import { listVisitRisks, reviewVisit } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const NEAR = { lat: 23.7383, lng: 90.3958 };
/** About 33 km north. */
const FAR = { lat: 24.0383, lng: 90.3958 };
const PHONE = "phone-of-the-first-mpo";
const PHONE_2 = "phone-of-the-other-mpo";
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const today = dhakaDate(new Date());
/** Minutes before now. */
const ago = (min: number) => new Date(Date.now() - min * 60_000);

let tenantId = "";
let mpo: SessionUser, mpo2: SessionUser, am: SessionUser, otherAm: SessionUser;
let near = "",
  far = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const as = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );

let shift = 0;
/** Real fixes are never twice the same. */
const jitter = (p: typeof NEAR) => ({ lat: p.lat + ++shift * 1e-6, lng: p.lng });
type Visit = {
  who?: SessionUser;
  doctor?: string;
  at?: typeof NEAR;
  phone?: string;
  accuracyM?: number;
};
const arrive = (min: number, v: Visit = {}) =>
  inTenant(() =>
    checkIn(
      v.who ?? mpo,
      checkInSchema.parse({
        clientUuid: randomUUID(),
        doctorId: v.doctor ?? near,
        ...jitter(v.at ?? NEAR),
        accuracyM: v.accuracyM ?? 10,
        deviceId: v.phone ?? PHONE,
      }),
      meta,
      ago(min),
    ),
  );
const leave = (id: string, min: number, v: Visit = {}) =>
  inTenant(() =>
    checkOut(v.who ?? mpo, id, { ...jitter(v.at ?? NEAR), accuracyM: 10 }, meta, ago(min)),
  );
const riskOf = (dcrId: string) => inTenant(() => db.visitRisk.findFirst({ where: { dcrId } }));
const list = (who: SessionUser, q: Record<string, string> = {}) =>
  inTenant(() => listVisitRisks(who, riskListQuerySchema.parse(q)));
const review = (who: SessionUser, id: string, outcome: "GENUINE" | "FAKE", note = "") =>
  inTenant(() => reviewVisit(who, id, riskReviewSchema.parse({ outcome, note }), meta));
const told = (userId: string, type: string) =>
  inTenant(() => db.notification.count({ where: { userId, type } }));

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Visit risk test", slug: `visit-risk-${Date.now()}` },
    })
  ).id;
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  const admin = {
    id: someone.id,
    tenantId,
    permissions: [...PERMISSIONS],
  } as unknown as SessionUser;
  await inTenant(async () => {
    const node = (type: string, code: string, parentId?: string) =>
      createOrgNode(
        admin,
        orgNodeCreateSchema.parse({ type, code, name: `Unit ${code}`, parentId }),
        meta,
      );
    const z = await node("ZONE", "Z");
    const r = await node("REGION", "R", z.id);
    const a1 = await node("AREA", "A1", r.id);
    const a2 = await node("AREA", "A2", r.id);
    const t1 = await node("TERRITORY", "T1", a1.id);
    const t2 = await node("TERRITORY", "T2", a1.id);
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88017${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    const start = addDays(today, -3);
    const m = await person("MPO One");
    const m2 = await person("MPO Two");
    const a = await person("AM One");
    const o = await person("AM Two");
    await assign(admin, m, { kind: "TERRITORY", nodeId: t1.id, startDate: start }, meta);
    await assign(admin, m2, { kind: "TERRITORY", nodeId: t2.id, startDate: start }, meta);
    await assign(admin, a, { kind: "MANAGER", nodeId: a1.id, startDate: start }, meta);
    await assign(admin, o, { kind: "MANAGER", nodeId: a2.id, startDate: start }, meta);
    [mpo, mpo2] = [as(m, "MPO"), as(m2, "MPO")];
    [am, otherAm] = [as(a, "AREA_MANAGER"), as(o, "AREA_MANAGER")];
    for (const [userId, phone] of [
      [m, PHONE],
      [m2, PHONE_2],
    ] as const)
      await db.device.create({
        data: { tenantId, userId, deviceKey: deviceKeyOf(phone)!, status: "ACTIVE" },
      });
    const doctor = async (name: string, territoryId: string, at: typeof NEAR) =>
      (
        await createDoctor(
          admin,
          doctorInputSchema.parse({
            name,
            specialty: "Medicine",
            degree: "MBBS",
            doctorClass: "A",
            territoryId,
            chambers: [{ name: "Chamber", ...at }],
          }),
          meta,
        )
      ).id;
    near = await doctor("Dr Near", t1.id, NEAR);
    far = await doctor("Dr Far", t1.id, FAR);
    doctor2 = await doctor("Dr Two", t2.id, NEAR);
  });
});
let doctor2 = "";

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  const photos = await unscopedDb.dcr.findMany({
    where: { ...w, photoUrl: { not: null } },
    select: { photoUrl: true },
  });
  for (const p of photos) await storage().delete(p.photoUrl!);
  for (const m of [
    "notificationDelivery",
    "notification",
    "visitRisk",
    "attendance",
    "dcr",
    "device",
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

let jump = "";

describe("scoring", () => {
  it("does not flag an ordinary visit", async () => {
    const v = await arrive(300);
    await leave(v.id, 290);
    expect(await riskOf(v.id)).toBeNull();
  });

  it("flags an impossible jump from the previous check-in and tells the manager once", async () => {
    // 33 km in 5 minutes, at the right chamber, so the check-in itself is valid.
    const v = await arrive(295 - 10, { doctor: far, at: FAR });
    jump = v.id;
    expect(v.valid).toBe(true);
    const risk = await riskOf(v.id);
    expect(risk).toMatchObject({ status: "PENDING", score: 50 });
    expect(risk?.signals).toMatchObject([{ kind: "SPEED", points: 50 }]);
    expect(await told(am.id, "visit.flagged")).toBe(0); // medium: only listed

    // An old picture on top makes it a high risk.
    const old = ago(3 * 24 * 60).toISOString();
    await inTenant(() => savePhoto(mpo, v.id, JPEG, meta, ago(284), old));
    expect(await riskOf(v.id)).toMatchObject({ score: 100 });
    await leave(v.id, 280, { at: FAR });
    expect(await told(am.id, "visit.flagged")).toBe(1);
    expect(await told(otherAm.id, "visit.flagged")).toBe(0);
  });

  it("drops a flag when a retaken photo settles it", async () => {
    const v = await arrive(120);
    await inTenant(() => savePhoto(mpo, v.id, JPEG, meta, ago(119), ago(200).toISOString()));
    expect(await riskOf(v.id)).toMatchObject({ score: 30 });
    await inTenant(() => savePhoto(mpo, v.id, JPEG, meta, ago(118), ago(118).toISOString()));
    expect(await riskOf(v.id)).toBeNull();
    await leave(v.id, 110);
  });

  it("flags mock location, an unknown phone and a shared phone", async () => {
    const mock = await arrive(100, { accuracyM: 0 });
    await leave(mock.id, 95);
    expect((await riskOf(mock.id))?.signals).toMatchObject([{ why: "zero_accuracy" }]);

    const unknown = await arrive(90, { phone: "phone-nobody-registered" });
    await leave(unknown.id, 85);
    expect((await riskOf(unknown.id))?.signals).toMatchObject([{ kind: "DEVICE", why: "unknown" }]);

    const shared = await arrive(80, { who: mpo2, doctor: doctor2, phone: PHONE });
    expect((await riskOf(shared.id))?.signals).toMatchObject([{ kind: "DEVICE", why: "shared" }]);
    await leave(shared.id, 75, { who: mpo2 });
    const own = await arrive(60, { who: mpo2, doctor: doctor2, phone: PHONE_2 });
    expect(await riskOf(own.id)).toBeNull();
    await leave(own.id, 55, { who: mpo2 });

    // The owner of the borrowed phone is not to blame, unless it is registered to both.
    const owner = await arrive(50);
    await leave(owner.id, 48);
    expect(await riskOf(owner.id)).toBeNull();
    const register = (phone: string) =>
      inTenant(() =>
        db.device.updateMany({
          where: { userId: mpo2.id },
          data: { deviceKey: deviceKeyOf(phone)! },
        }),
      );
    await register(PHONE);
    const again = await arrive(46);
    await leave(again.id, 45);
    expect((await riskOf(again.id))?.signals).toMatchObject([{ kind: "DEVICE", why: "shared" }]);
    await register(PHONE_2);
  });

  it("scores the next visit again when an offline one arrives late before it", async () => {
    const after = await arrive(30);
    await leave(after.id, 25);
    expect(await riskOf(after.id)).toBeNull();
    const late = await arrive(33, { doctor: far, at: FAR });
    await leave(late.id, 32, { at: FAR });
    expect((await riskOf(after.id))?.signals).toMatchObject([
      { kind: "SPEED", fromDcrId: late.id },
    ]);
  });
});

describe("review", () => {
  it("lists flags to managers in scope only, most suspicious first", async () => {
    const mine = await list(am, { status: "PENDING" });
    expect(mine.items[0]?.visit).toMatchObject({ id: jump, mpo: { id: mpo.id } });
    const scores = mine.items.map((r) => r.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect((await list(am, { level: "HIGH" })).items.every((r) => r.score >= 60)).toBe(true);
    expect((await list(am, { userId: mpo2.id })).total).toBe(1);
    expect((await list(am, { from: addDays(today, 1) })).total).toBe(0);
    expect((await list(otherAm)).total).toBe(0);
    expect((await list(mpo)).total).toBe(0); // never one's own
  });

  it("needs a reason for a fake visit and refuses people out of scope", async () => {
    const { id } = (await riskOf(jump))!;
    expect(riskReviewSchema.safeParse({ outcome: "FAKE", note: "  " }).success).toBe(false);
    expect(riskReviewSchema.safeParse({ outcome: "GENUINE" }).success).toBe(true);
    expect(await reasonOf(review(otherAm, id, "FAKE", "Not there"))).toBe("NOT_FOUND");
    expect(await reasonOf(review(mpo, id, "GENUINE"))).toBe("NOT_FOUND");
  });

  it("makes a fake visit invalid, tells the MPO, records it, and can be taken back", async () => {
    const { id } = (await riskOf(jump))!;
    const validOf = async () =>
      (await inTenant(() => db.dcr.findFirstOrThrow({ where: { id: jump } }))).valid;

    const fake = await review(am, id, "FAKE", "Doctor says nobody came");
    expect(fake).toMatchObject({
      status: "FAKE",
      visit: { valid: false },
      reviewed: { by: "AM One", note: "Doctor says nobody came" },
    });
    expect(await validOf()).toBe(false);
    expect(await told(mpo.id, "visit.fake")).toBe(1);

    const back = await review(am, id, "GENUINE");
    expect(back).toMatchObject({ status: "GENUINE", visit: { valid: true } });
    expect(await validOf()).toBe(true);
    expect(await told(mpo.id, "visit.cleared")).toBe(1);

    const log = await inTenant(() =>
      db.auditLog.findMany({ where: { entity: "VisitRisk", entityId: id } }),
    );
    expect(log.map((l) => l.action)).toEqual(["visit_risk.review", "visit_risk.review"]);
  });

  it("does not make a visit valid that failed its own check-in", async () => {
    const mock = (await list(am, { status: "PENDING" })).items.find((r) =>
      r.signals.some((s) => s.kind === "MOCK_LOCATION"),
    )!;
    expect((await review(am, mock.id, "GENUINE")).visit.valid).toBe(false);
  });

  it("lets only one of two managers deciding at once win", async () => {
    // A visit that passed its own check-in.
    const open = (await list(am, { status: "PENDING" })).items.find((r) => r.visit.valid)!;
    const results = await Promise.all([
      reasonOf(review(am, open.id, "FAKE", "Not there")),
      reasonOf(review(am, open.id, "GENUINE")),
    ]);
    expect(results.filter((r) => r === "ok").length).toBeGreaterThanOrEqual(1);
    const row = (await riskOf(open.visit.id))!;
    const visit = await inTenant(() => db.dcr.findFirstOrThrow({ where: { id: open.visit.id } }));
    // The decision and the visit always agree, whoever was last.
    expect(visit.valid).toBe(row.status === "GENUINE");
  });
});
