/** The field rules a company relies on, through the real routes and database. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, dateToDay, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { getTerritoryAt } from "@/modules/assignments/service";
import { call, current, type Reply } from "./client";
import { createCompany, inCompany, removeCompany, type Company } from "./company";
import { loadRoutes, type Route } from "./routes";

vi.mock("@/lib/auth", () => ({ auth: () => Promise.resolve(current.session) }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve(new Map()),
}));
vi.mock("@/lib/rate-limit", () => ({
  consume: () => Promise.resolve({ allowed: true, remaining: 1, retryAfterSec: 1 }),
  reset: () => Promise.resolve(),
}));

let c: Company;
let routes: Route[] = [];
const route = (name: string) => routes.find((r) => r.name === name)!;
const data = <T>(r: Reply): T => (JSON.parse(r.text) as { data: T }).data;
const mpo = () => c.as("MPO");
const M_PER_DEG_LAT = 111_195;

beforeAll(async () => {
  routes = await loadRoutes();
  c = await createCompany("field");
}, 120_000);

afterAll(async () => {
  if (c) await removeCompany(c.tenantId);
  await unscopedDb.$disconnect();
}, 60_000);

beforeEach(async () => {
  // Visits left open by the demo or by the test before.
  await unscopedDb.dcr.updateMany({
    where: { tenantId: c.tenantId, mpoId: c.ids.mpo, checkOutAt: null },
    data: { checkOutAt: new Date() },
  });
});

type Visit = { id: string; valid: boolean; distanceM: number };
const checkIn = async (metersNorth: number, accuracyM = 10, doctorId = c.ids.doctor) => {
  const { lat, lng, id: chamberId } = c.ids.chamber;
  return call(route("POST dcr/check-in"), {
    user: mpo(),
    body: {
      clientUuid: randomUUID(),
      doctorId,
      chamberId,
      lat: lat + metersNorth / M_PER_DEG_LAT,
      lng,
      accuracyM,
    },
  });
};

async function saveSettings(change: Record<string, unknown>): Promise<void> {
  const user = c.as("SUPER_ADMIN");
  const now = data<object>(await call(route("GET settings"), { user }));
  const saved = await call(route("PUT settings"), { user, body: { ...now, ...change } });
  expect(saved.status).toBe(200);
}

describe("GPS radius", () => {
  it.each([
    { radius: 200, at: 0, accuracy: 10, valid: true },
    { radius: 200, at: 199, accuracy: 10, valid: true },
    { radius: 200, at: 202, accuracy: 10, valid: false },
    { radius: 50, at: 60, accuracy: 10, valid: false },
    { radius: 500, at: 400, accuracy: 10, valid: true },
    { radius: 200, at: 0, accuracy: 51, valid: false },
    { radius: 200, at: 0, accuracy: 0, valid: false },
  ])(
    "radius $radius m, $at m away, accuracy $accuracy m → valid: $valid",
    async ({ radius, at, accuracy, valid }) => {
      await saveSettings({ gpsRadiusM: radius, gpsAccuracyM: 50 });
      const reply = await checkIn(at, accuracy);
      expect(reply.status).toBe(201);
      const visit = data<Visit>(reply);
      expect(visit.valid).toBe(valid);
      expect(Math.abs(visit.distanceM - at)).toBeLessThanOrEqual(1);
    },
  );

  it("takes the verdict from the server, not from the phone", async () => {
    await saveSettings({ gpsRadiusM: 200, gpsAccuracyM: 50 });
    const { lat, lng } = c.ids.chamber;
    const reply = await call(route("POST dcr/check-in"), {
      user: mpo(),
      body: {
        clientUuid: randomUUID(),
        doctorId: c.ids.doctor,
        lat: lat + 5_000 / M_PER_DEG_LAT,
        lng,
        accuracyM: 10,
        valid: true,
        distanceM: 0,
      },
    });
    const visit = data<Visit>(reply);
    expect(visit.valid).toBe(false);
    expect(visit.distanceM).toBeGreaterThan(4_900);
  });
});

describe("sample stock", () => {
  const report = (id: string, batchId: string, qty: number) =>
    call(route("PUT dcr/[id]/report"), {
      user: mpo(),
      params: { id },
      body: { products: [], samples: [{ batchId, qty }] },
    });
  const checkOut = (id: string) =>
    call(route("POST dcr/[id]/check-out"), {
      user: mpo(),
      params: { id },
      body: { lat: c.ids.chamber.lat, lng: c.ids.chamber.lng, accuracyM: 10 },
    });
  const held = async (batchId: string) => {
    const sum = await unscopedDb.sampleLedger.aggregate({
      where: { tenantId: c.tenantId, mpoId: c.ids.mpo, batchId },
      _sum: { qty: true },
    });
    return sum._sum.qty ?? 0;
  };

  it("blocks giving more than the MPO holds, and samples the MPO does not hold", async () => {
    await saveSettings({ sampleLimitPerDoctorPerMonth: 1000 });
    const { id } = data<Visit>(await checkIn(0));
    const stock = await held(c.ids.batch);
    expect(stock).toBeGreaterThan(0);

    const tooMany = await report(id, c.ids.batch, stock + 1);
    expect([tooMany.status, tooMany.reason]).toEqual([400, "insufficient_stock"]);

    const { productId, expiry } = await unscopedDb.sampleBatch.findFirstOrThrow({
      where: { id: c.ids.batch },
    });
    const fresh = await unscopedDb.sampleBatch.create({
      data: { tenantId: c.tenantId, productId, expiry, batchNo: "NEVER-GIVEN", qtyReceived: 500 },
    });
    const none = await report(id, fresh.id, 1);
    expect([none.status, none.reason]).toEqual([400, "no_stock"]);
    expect(await held(c.ids.batch)).toBe(stock);
  });

  it("checks again at check-out, when the stock went elsewhere in between", async () => {
    await saveSettings({ sampleLimitPerDoctorPerMonth: 1000 });
    const { id } = data<Visit>(await checkIn(0));
    const stock = await held(c.ids.batch);
    expect((await report(id, c.ids.batch, stock)).status).toBe(200);
    const used = await unscopedDb.sampleLedger.create({
      data: {
        tenantId: c.tenantId,
        mpoId: c.ids.mpo,
        batchId: c.ids.batch,
        type: "ADJUST",
        qty: -1,
        createdById: c.ids.mpo,
      },
    });
    const refused = await checkOut(id);
    expect([refused.status, refused.reason]).toEqual([400, "insufficient_stock"]);
    expect(await held(c.ids.batch)).toBe(stock - 1);

    await unscopedDb.sampleLedger.delete({ where: { id: used.id } });
    expect((await checkOut(id)).status).toBe(200);
    expect(await held(c.ids.batch)).toBe(0);
  });
});

describe("effective-dated assignments", () => {
  const at = (day: string, time = "12:00") => new Date(`${day}T${time}:00+06:00`);
  const codeOn = (instant: Date) =>
    inCompany(c, async () => (await getTerritoryAt(c.ids.mpo, instant))?.code ?? null);

  it("finds the territory a person held on a day, to the minute of the change", async () => {
    // The demo moved this MPO from Motijheel to Dhanmondi: a closed row, then a new one.
    const rows = await unscopedDb.territoryAssignment.findMany({
      where: { tenantId: c.tenantId, userId: c.ids.mpo },
      orderBy: { startDate: "asc" },
    });
    expect(rows).toHaveLength(2);
    const first = dateToDay(rows[0].startDate);
    const moved = dateToDay(rows[1].startDate);
    expect(dateToDay(rows[0].endDate!)).toBe(moved);

    expect(await codeOn(at(addDays(first, -1)))).toBeNull();
    expect(await codeOn(at(first, "00:00"))).toBe("MTJ-1");
    expect(await codeOn(at(addDays(moved, -1), "23:59"))).toBe("MTJ-1");
    expect(await codeOn(at(moved, "00:00"))).toBe("DHN-1");
    expect(await codeOn(new Date())).toBe("DHN-1");
  });

  it("a transfer closes the old row, keeps history and moves what the MPO can see", async () => {
    const user = c.as("SUPER_ADMIN");
    const today = dhakaDate(new Date());
    const { person } = c.ids;
    const open = () =>
      unscopedDb.territoryAssignment.findMany({
        where: { tenantId: c.tenantId, userId: person },
        orderBy: { startDate: "asc" },
      });
    const before = await open();
    const target = c.ctx.nodeId["UTT-1"] ?? c.ctx.territories[2].id;
    expect(before.at(-1)!.territoryId).not.toBe(target);

    const saved = await call(route("POST users/[id]/assignments"), {
      user,
      params: { id: person },
      body: { kind: "TERRITORY", nodeId: target, startDate: today },
    });
    expect([saved.status, saved.message]).toEqual([201, null]);

    const after = await open();
    expect(after).toHaveLength(before.length + 1);
    expect(after.at(-2)).toMatchObject({
      id: before.at(-1)!.id,
      territoryId: before.at(-1)!.territoryId,
      startDate: before.at(-1)!.startDate,
    });
    expect(dateToDay(after.at(-2)!.endDate!)).toBe(today);
    expect(after.at(-1)).toMatchObject({ territoryId: target, endDate: null });

    // Yesterday's question still gets yesterday's answer.
    const then = await inCompany(c, () => getTerritoryAt(person, at(addDays(today, -1))));
    expect(then?.id).toBe(before.at(-1)!.territoryId);

    // The MPO sees the new territory's doctors and no longer the old ones.
    const deviceKey = `${c.tenantId}-person`;
    await unscopedDb.device.create({
      data: { tenantId: c.tenantId, userId: person, deviceKey, status: "ACTIVE" },
    });
    const asPerson = { ...mpo(), id: person, deviceKey };
    const list = await call(route("GET doctors"), { user: asPerson, query: { pageSize: "100" } });
    const seen = data<{ territory: { id: string } }[]>(list).map((d) => d.territory.id);
    expect(new Set(seen)).toEqual(new Set([target]));
    const old = c.ctx.territories[1].doctors[0].id;
    const gone = await call(route("GET doctors/[id]"), { user: asPerson, params: { id: old } });
    expect(gone.status).toBe(404);
  });

  it("refuses an assignment that overlaps history", async () => {
    const reply = await call(route("POST users/[id]/assignments"), {
      user: c.as("SUPER_ADMIN"),
      params: { id: c.ids.mpo },
      body: { kind: "TERRITORY", nodeId: c.ctx.territories[2].id, startDate: "2020-01-01" },
    });
    expect([400, 409]).toContain(reply.status);
    expect(reply.badInput).toBe(false);
  });
});

describe("call average", () => {
  it("counts a morning and an evening visit of one day as one field day", async () => {
    const day = addDays(dhakaDate(new Date()), -200);
    const { lat, lng } = c.ids.chamber;
    for (const time of ["00:30", "09:00", "17:00", "23:30"]) {
      const at = new Date(`${day}T${time}:00+06:00`);
      await inCompany(c, () =>
        db.dcr.create({
          data: {
            clientUuid: randomUUID(),
            mpoId: c.ids.mpo,
            doctorId: c.ids.doctor,
            checkInAt: at,
            checkOutAt: at,
            checkInLat: lat,
            checkInLng: lng,
            checkInAccuracyM: 10,
            distanceM: 0,
            valid: true,
            flags: {},
          },
        }),
      );
    }
    const reply = await call(route("GET reports/[key]"), {
      user: c.as("SUPER_ADMIN"),
      params: { key: "call-average" },
      query: { from: day, to: day },
    });
    const { rows } = data<{ rows: { id: string; fieldDays: number; calls: number }[] }>(reply);
    expect(rows.find((r) => r.id === c.ids.mpo)).toMatchObject({ fieldDays: 1, calls: 4 });
  });
});
