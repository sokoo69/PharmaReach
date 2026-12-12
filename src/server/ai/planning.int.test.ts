/**
 * Sales forecast and today's route from real records: Dhaka months, scope, and what counts as a
 * sale, against the real database (npm run test:int). Throwaway tenant, removed afterwards.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { exporterFor } from "@/modules/exports/registry";
import type { ForecastQuery } from "@/modules/forecast/schema";
import { getOfflineBundle } from "@/modules/mpo/offline-service";
import { addMonths } from "@/modules/tour-plans/rules";
import { salesForecast } from "./forecast-service";

const today = dhakaDate(new Date());
const month = today.slice(0, 7);
const at = (x: number) => ({ lat: 23.74, lng: 90.37 + x * 0.0098 });

let tenantId = "";
const id: Record<string, string> = {};
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const as = (userId: string, role: keyof typeof SYSTEM_ROLES) =>
  ({
    id: userId,
    tenantId,
    permissions: [...SYSTEM_ROLES[role].permissions],
  }) as unknown as SessionUser;
const forecast = (who: SessionUser, q: Partial<ForecastQuery> = {}) =>
  inTenant(() => salesForecast(who, { basis: "SECONDARY", ...q }));

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Planning test", slug: `planning-${Date.now()}` },
    })
  ).id;
  await inTenant(async () => {
    const node = async (
      type: "ZONE" | "REGION" | "AREA" | "TERRITORY",
      code: string,
      parentId?: string,
    ) => (await db.orgNode.create({ data: { type, code, name: code, parentId } })).id;
    id.zone = await node("ZONE", "Z");
    id.region = await node("REGION", "R", id.zone);
    id.a1 = await node("AREA", "A1", id.region);
    id.a2 = await node("AREA", "A2", id.region);
    id.t1 = await node("TERRITORY", "T1", id.a1);
    id.t2 = await node("TERRITORY", "T2", id.a1);
    id.t3 = await node("TERRITORY", "T3", id.a2);
    for (const key of ["mpo", "am"])
      id[key] = (await unscopedDb.user.create({ data: { tenantId, name: key } })).id;
    const startDate = dayToDate(addDays(today, -5));
    await db.territoryAssignment.create({
      data: { userId: id.mpo!, territoryId: id.t1, startDate },
    });
    await db.managerAssignment.create({ data: { managerId: id.am!, nodeId: id.a1, startDate } });

    id.depot = (await db.depot.create({ data: { code: "D1", name: "Depot" } })).id;
    id.distributor = (
      await db.distributor.create({ data: { code: "X1", name: "Dist", depotId: id.depot } })
    ).id;
    id.product = (await db.product.create({ data: { code: "P1", name: "P", price: "1.00" } })).id;
    const pharmacy = async (name: string, territoryId: string, x: number) =>
      (await db.pharmacy.create({ data: { name, territoryId, ...at(x) } })).id;
    id.p1 = await pharmacy("One", id.t1, 3);
    id.p2 = await pharmacy("Two", id.t1, 1);
    id.p3 = await pharmacy("Three", id.t1, 2);
    const order = (
      territoryId: string,
      orderedAt: string,
      total: string,
      status: "DELIVERED" | "PENDING" = "DELIVERED",
    ) =>
      db.order.create({
        data: {
          orderNo: randomUUID().slice(0, 12),
          clientUuid: randomUUID(),
          pharmacyId: id.p1!,
          mpoId: id.mpo!,
          depotId: id.depot!,
          territoryId,
          status,
          total,
          creditLimit: "0",
          dueAmount: "0",
          orderedAt: new Date(orderedAt),
        },
      });
    const [m3, m2, m1] = [-3, -2, -1].map((n) => addMonths(month, n));
    await order(id.t1, `${m3}-10T10:00:00+06:00`, "100.00");
    // The first and the last minutes of a Dhaka month, which are other months in UTC or if the
    // offset is applied the wrong way round.
    await order(id.t1, `${m2}-01T00:05:00+06:00`, "200.50");
    await order(id.t1, `${addDays(`${month}-01`, -1)}T23:55:00+06:00`, "300.00");
    await order(id.t1, `${m1}-10T10:00:00+06:00`, "900.00", "PENDING");
    await order(id.t1, `${month}-01T00:01:00+06:00`, "40.00");
    await order(id.t2, `${m1}-10T10:00:00+06:00`, "70.00");
    await order(id.t3, `${m1}-10T10:00:00+06:00`, "5000.00");
    for (const [i, m] of [m3, m2, m1].entries())
      await db.salesImport.create({
        data: {
          invoiceNo: `I${i}`,
          invoiceDate: dayToDate(`${m}-01`),
          distributorId: id.distributor,
          territoryId: id.t1,
          productId: id.product,
          qty: 1,
          value: "1000.00",
          createdById: id.mpo!,
        },
      });

    const plan = await db.tourPlan.create({
      data: { ownerId: id.mpo!, month, status: "APPROVED" },
    });
    for (const p of ["p1", "p2", "p3"])
      id[`item-${p}`] = (
        await db.tourPlanItem.create({
          data: { planId: plan.id, date: dayToDate(today), pharmacyId: id[p] },
        })
      ).id;
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { where: { tenantId } };
  await unscopedDb.dcr.deleteMany(w);
  await unscopedDb.tourPlanItem.deleteMany(w);
  await unscopedDb.tourPlan.deleteMany(w);
  await unscopedDb.order.deleteMany(w);
  await unscopedDb.salesImport.deleteMany(w);
  await unscopedDb.distributor.deleteMany(w);
  await unscopedDb.depot.deleteMany(w);
  await unscopedDb.pharmacy.deleteMany(w);
  await unscopedDb.product.deleteMany(w);
  await unscopedDb.territoryAssignment.deleteMany(w);
  await unscopedDb.managerAssignment.deleteMany(w);
  for (const type of ["TERRITORY", "AREA", "REGION", "ZONE"] as const)
    await unscopedDb.orgNode.deleteMany({ where: { tenantId, type } });
  await unscopedDb.user.deleteMany(w);
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("sales forecast", () => {
  it("uses delivered orders in Dhaka months, for the manager's own territories", async () => {
    const data = await forecast(as(id.am!, "AREA_MANAGER"));
    expect(data.months).toEqual([month, addMonths(month, 1), addMonths(month, 2)]);
    expect(data.rows.map((r) => r.code)).toEqual(["T1", "T2"]);
    expect(data.rows[0]).toMatchObject({
      area: "A1",
      lastMonth: "300.00",
      soFar: "40.00",
      // (100 + 200.50 + 300) / 3 = 200.17, in whole taka.
      next: ["200.00", "200.00", "200.00"],
      seasonal: false,
      errorPct: null,
    });
    // One month of sales is too little.
    expect(data.rows[1]).toMatchObject({ lastMonth: "70.00", next: null });
    expect(data.total).toEqual({
      lastMonth: "370.00",
      soFar: "40.00",
      next: ["200.00", "200.00", "200.00"],
      without: 1,
    });
    expect(data.history).toHaveLength(12);
    expect(data.history.slice(-3).map((h) => h.value)).toEqual(["100.00", "200.50", "370.00"]);
  });

  it("works on primary sales, for one unit, and refuses units outside the scope", async () => {
    const am = as(id.am!, "AREA_MANAGER");
    const primary = await forecast(am, { basis: "PRIMARY", node: id.t1 });
    expect(primary.rows).toHaveLength(1);
    expect(primary.rows[0]).toMatchObject({ next: ["1000.00", "1000.00", "1000.00"] });
    await expect(forecast(am, { node: id.a2 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const all = await forecast(as(id.am!, "NATIONAL_SALES_MANAGER"));
    expect(all.rows.map((r) => r.code)).toEqual(["T1", "T2", "T3"]);
  });

  it("exports what is on screen", async () => {
    const exporter = exporterFor("sales-forecast")!;
    const data = await inTenant(() =>
      exporter.build(as(id.am!, "AREA_MANAGER"), exporter.parse({ basis: "SECONDARY" }), (k) => k),
    );
    for (const row of [...data.rows, data.totals!])
      expect(row).toHaveLength(exporter.columns.length);
    expect(data.rows[1]).toEqual(["T2 · T2", "A1", "70.00", "0.00", null, null, null, null]);
  });
});

describe("today's route", () => {
  const route = async () =>
    (await inTenant(() => getOfflineBundle(as(id.mpo!, "MPO")))).today.route!;

  it("comes with the offline data, and continues from the last check-in", async () => {
    const before = await route();
    expect(before.fromLastCheckIn).toBe(false);
    expect([
      ["item-p2", "item-p3", "item-p1"],
      ["item-p1", "item-p3", "item-p2"],
    ]).toContainEqual(before.stops.map((s) => Object.keys(id).find((k) => id[k] === s.id)));
    expect(before.meters).toBeLessThan(before.plannedMeters);

    await inTenant(() =>
      db.dcr.create({
        data: {
          clientUuid: randomUUID(),
          mpoId: id.mpo!,
          pharmacyId: id.p2!,
          planItemId: id["item-p2"]!,
          checkInAt: new Date(),
          checkInLat: at(1).lat,
          checkInLng: at(1).lng,
          checkInAccuracyM: 10,
          valid: true,
        },
      }),
    );
    const after = await route();
    expect(after).toMatchObject({ visited: [id["item-p2"]], fromLastCheckIn: true });
    expect(after.stops.map((s) => s.id)).toEqual([id["item-p3"], id["item-p1"]]);
  });
});
