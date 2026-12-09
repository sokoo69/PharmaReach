/**
 * Core reports against the real database (npm run test:int): each of the six reports gives the
 * expected figures for a known month, stays inside the viewer's scope, and refuses units outside it.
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
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { reportParamsSchema, type ReportKey } from "./schema";
import { runReport } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
/** Last month: a complete, fixed range. */
const lmEnd = addDays(`${today.slice(0, 7)}-01`, -1);
const LM = lmEnd.slice(0, 7);
const lmDay = (d: number) => `${LM}-${String(d).padStart(2, "0")}`;
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+06:00`);
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, other: SessionUser;
let am: SessionUser, nsm: SessionUser;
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
      data: { name: "Reports test", slug: `reports-${Date.now()}` },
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
            phone: `+88016${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    for (const k of ["mpo", "other", "am", "nsm"]) ids[k] = await person(`Person ${k}`);
    const start = addDays(lmEnd, -60);
    await assign(admin, ids.mpo!, { kind: "TERRITORY", nodeId: ids.t1!, startDate: start }, meta);
    await assign(admin, ids.other!, { kind: "TERRITORY", nodeId: ids.t2!, startDate: start }, meta);
    await assign(admin, ids.am!, { kind: "MANAGER", nodeId: ids.a1!, startDate: start }, meta);
    mpo = asRole(ids.mpo!, "MPO");
    other = asRole(ids.other!, "MPO");
    am = asRole(ids.am!, "AREA_MANAGER");
    nsm = asRole(ids.nsm!, "NATIONAL_SALES_MANAGER");
    const doctor = async (name: string, territoryId: string, doctorClass: string) =>
      (
        await createDoctor(
          admin,
          doctorInputSchema.parse({
            name,
            specialty: "Medicine",
            degree: "MBBS",
            doctorClass,
            territoryId,
            chambers: [{ name: "Chamber", ...CHAMBER }],
          }),
          meta,
        )
      ).id;
    ids.dA = await doctor("Dr A", ids.t1!, "A");
    ids.dB = await doctor("Dr B", ids.t1!, "B");
    ids.dC = await doctor("Dr C", ids.t1!, "A");
    ids.dX = await doctor("Dr X", ids.t2!, "A");

    const fix = { ...CHAMBER, accuracyM: 10 };
    const visit = async (who: SessionUser, doctorId: string, when: Date) => {
      const v = await checkIn(
        who,
        checkInSchema.parse({ clientUuid: randomUUID(), doctorId, ...fix }),
        meta,
        when,
      );
      await checkOut(who, v.id, fix, meta, new Date(when.getTime() + 600_000));
    };
    await visit(mpo, ids.dA!, at(lmDay(2), "10:00"));
    await visit(mpo, ids.dB!, at(lmDay(2), "11:00"));
    await visit(mpo, ids.dA!, at(lmDay(3), "10:00"));
    await visit(other, ids.dX!, at(lmDay(2), "10:00"));

    const p1 = await db.product.create({ data: { code: "P1", name: "Napa", price: "10.00" } });
    const p2 = await db.product.create({ data: { code: "P2", name: "Seclo", price: "100.00" } });
    const depot = await db.depot.create({ data: { code: "D1", name: "Depot" } });
    const pharmacy = await db.pharmacy.create({
      data: { territoryId: ids.t1!, name: "Pharmacy", lat: CHAMBER.lat, lng: CHAMBER.lng },
    });
    let o = 0;
    const order = (
      mpoId: string,
      territoryId: string,
      status: "DELIVERED" | "CANCELLED",
      productId: string,
      qty: number,
      total: string,
    ) =>
      db.order.create({
        data: {
          orderNo: `O-${++o}`,
          clientUuid: randomUUID(),
          pharmacyId: pharmacy.id,
          mpoId,
          depotId: depot.id,
          territoryId,
          status,
          total,
          creditLimit: "0.00",
          dueAmount: "0.00",
          orderedAt: at(lmDay(2), "12:00"),
          items: { create: [{ tenantId, productId, qty, unitPrice: "1.00", lineTotal: total }] },
        },
      });
    await order(mpo.id, ids.t1!, "DELIVERED", p1.id, 10, "1000.00");
    await order(mpo.id, ids.t1!, "CANCELLED", p1.id, 5, "500.00");
    await order(other.id, ids.t2!, "DELIVERED", p2.id, 3, "300.00");
    const distributor = await db.distributor.create({
      data: { code: "DS1", name: "Distributor", depotId: depot.id },
    });
    await db.salesImport.create({
      data: {
        invoiceNo: "INV-1",
        invoiceDate: dayToDate(lmDay(4)),
        distributorId: distributor.id,
        territoryId: ids.t1!,
        productId: p1.id,
        qty: 5,
        value: "400.00",
        createdById: admin.id,
      },
    });
    await db.target.create({
      data: {
        type: "SECONDARY",
        year: Number(LM.slice(0, 4)),
        territoryId: ids.t1!,
        annualValue: "24000.00",
        weights: [],
        createdById: admin.id,
        months: { create: [{ tenantId, month: Number(LM.slice(5)), value: "2000.00" }] },
      },
    });
    const expense = (status: "APPROVED" | "SUBMITTED", day: number, total: string) =>
      db.expense.create({
        data: {
          mpoId: mpo.id,
          day: dayToDate(lmDay(day)),
          visits: 1,
          km: "1.0",
          outstation: false,
          daAmount: total,
          taAmount: "0.00",
          total,
          rates: {},
          route: [],
          status,
        },
      });
    await expense("APPROVED", 2, "100.00");
    await expense("SUBMITTED", 3, "50.00");
    const batch = await db.sampleBatch.create({
      data: {
        productId: p1.id,
        batchNo: "B1",
        expiry: dayToDate(addDays(today, 365)),
        qtyReceived: 100,
      },
    });
    await db.sampleAllocation.create({
      data: { mpoId: mpo.id, month: LM, productId: p1.id, qty: 20 },
    });
    const ledger = {
      mpoId: mpo.id,
      batchId: batch.id,
      createdById: admin.id,
      createdAt: at(lmDay(2), "09:00"),
    };
    await db.sampleLedger.create({ data: { ...ledger, type: "ALLOCATE", qty: 20, month: LM } });
    await db.sampleLedger.create({
      data: { ...ledger, type: "ISSUE", qty: -5, doctorId: ids.dA! },
    });
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "sampleLedger",
    "sampleAllocation",
    "sampleBatch",
    "expense",
    "salesImport",
    "distributor",
    "targetMonth",
    "target",
    "orderItem",
    "order",
    "pharmacy",
    "depot",
    "product",
    "attendance",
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

const run = (who: SessionUser, key: ReportKey, node?: string) =>
  inTenant(() =>
    runReport(who, key, reportParamsSchema.parse({ from: `${LM}-01`, to: lmEnd, node })),
  );

describe("core reports", () => {
  it("doctor coverage and call average per MPO", async () => {
    const cov = await run(nsm, "doctor-coverage");
    expect(cov.rows.find((r) => r.id === mpo.id)).toMatchObject({
      territory: "T1",
      doctors: 3,
      visited: 2,
      coveragePct: 66.7,
      aDoctors: 2,
      aVisited: 1,
      aCoveragePct: 50,
      doctorCalls: 3,
    });
    expect(cov.totals).toMatchObject({ doctors: 4, visited: 3, coveragePct: 75 });

    const calls = await run(nsm, "call-average");
    expect(calls.rows.find((r) => r.id === mpo.id)).toMatchObject({
      fieldDays: 2,
      calls: 3,
      avgCalls: 1.5,
      doctorCalls: 3,
      pharmacyCalls: 0,
      validCalls: 3,
      validPct: 100,
    });
    expect(calls.totals).toMatchObject({ fieldDays: 3, calls: 4 });
  });

  it("product-wise sales and territory comparison", async () => {
    const products = await run(nsm, "product-sales");
    expect(
      products.rows.map((r) => [
        r.product,
        r.secondaryQty,
        r.secondaryValue,
        r.primaryValue,
        r.totalValue,
      ]),
    ).toEqual([
      ["P1 · Napa", 10, "1000.00", "400.00", "1400.00"],
      ["P2 · Seclo", 3, "300.00", "0.00", "300.00"],
    ]);
    expect(products.totals).toMatchObject({ totalValue: "1700.00", sharePct: 100 });

    const terr = await run(nsm, "territory-comparison");
    expect(
      terr.rows.map((r) => [
        r.territory,
        r.target,
        r.secondaryValue,
        r.achievementPct,
        r.primaryValue,
        r.orders,
        r.calls,
      ]),
    ).toEqual([
      ["T1 · Unit T1", "2000.00", "1000.00", 50, "400.00", 1, 3],
      ["T2 · Unit T2", "0.00", "300.00", null, "0.00", 1, 1],
    ]);
  });

  it("sample utilization and expense vs sales", async () => {
    const samples = await run(nsm, "sample-utilization");
    expect(samples.rows.find((r) => r.id === mpo.id)).toMatchObject({
      planned: 20,
      received: 20,
      issued: 5,
      returned: 0,
      doctorsGiven: 1,
      utilizationPct: 25,
    });
    const exp = await run(nsm, "expense-sales");
    expect(exp.rows.find((r) => r.id === mpo.id)).toMatchObject({
      expense: "100.00",
      pendingExpense: "50.00",
      sales: "1000.00",
      ratioPct: 10,
    });
    expect(exp.rows.find((r) => r.id === other.id)).toMatchObject({ expense: "0.00", ratioPct: 0 });
  });

  it("stays inside the viewer's scope", async () => {
    const mine = await run(am, "territory-comparison");
    expect(mine.rows.map((r) => r.territory)).toEqual(["T1 · Unit T1"]);
    const people = await run(am, "call-average");
    expect(people.rows.map((r) => r.id)).toEqual([mpo.id]);
    const narrowed = await run(nsm, "product-sales", ids.a2);
    expect(narrowed.rows.map((r) => r.product)).toEqual(["P2 · Seclo"]);
    expect(await reasonOf(run(am, "product-sales", ids.a2))).toBe("NOT_FOUND");
    expect(await reasonOf(run(mpo, "doctor-coverage", ids.a1))).toBe("NOT_FOUND");
  });
});
