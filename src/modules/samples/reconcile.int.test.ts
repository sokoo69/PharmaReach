/**
 * Monthly sample count, Area Manager approval and misuse alerts, against the real database
 * (npm run test:int). Throwaway tenant; everything it creates is removed afterwards.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { saveReport } from "@/modules/dcr/report";
import { checkInSchema, reportSchema } from "@/modules/dcr/schema";
import { checkIn, checkOut } from "@/modules/dcr/service";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createUser } from "@/modules/users/account-service";
import { listAlerts, resolveAlert } from "./alerts";
import { decideCount, getMyCount, listCountsToReview, submitCount } from "./reconcile";
import { allocationInputSchema, batchInputSchema, countInputSchema } from "./schema";
import { allocate, createBatch } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let mpo: SessionUser, am: SessionUser, otherAm: SessionUser;
let doctorId = "",
  b1 = "",
  b2 = "",
  b3 = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const as = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const stock = (b: string) =>
  inTenant(() =>
    db.sampleLedger.aggregate({ where: { mpoId: mpo.id, batchId: b }, _sum: { qty: true } }),
  ).then((r) => r._sum.qty ?? 0);
const count = (lines: { batchId: string; counted: number }[]) =>
  inTenant(() => submitCount(mpo, countInputSchema.parse({ lines }), meta));

/** A whole doctor visit that gives `qty` of batch b2. */
async function give(qty: number) {
  await inTenant(async () => {
    const v = await checkIn(
      mpo,
      checkInSchema.parse({ clientUuid: randomUUID(), doctorId, ...CHAMBER, accuracyM: 10 }),
      meta,
    );
    await saveReport(
      mpo,
      v.id,
      reportSchema.parse({ products: [], samples: [{ batchId: b2, qty }] }),
      meta,
    );
    await checkOut(mpo, v.id, { ...CHAMBER, accuracyM: 10 }, meta);
  });
}

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: {
        name: "Sample count test",
        slug: `sample-count-${Date.now()}`,
        settings: {
          sampleLimitPerDoctorPerMonth: 10,
          sampleAlertDoctorPct: 80,
          sampleAlertMismatchUnits: 3,
        },
      },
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
    const [m, a, o] = [await person("MPO"), await person("AM One"), await person("AM Two")];
    await assign(admin, m, { kind: "TERRITORY", nodeId: t1.id, startDate: start }, meta);
    await assign(admin, a, { kind: "MANAGER", nodeId: a1.id, startDate: start }, meta);
    await assign(admin, o, { kind: "MANAGER", nodeId: a2.id, startDate: start }, meta);
    mpo = as(m, "MPO");
    am = as(a, "AREA_MANAGER");
    otherAm = as(o, "AREA_MANAGER");
    const pm = as(someone.id, "PRODUCT_MANAGER");
    doctorId = (
      await createDoctor(
        admin,
        doctorInputSchema.parse({
          name: "Dr Count",
          specialty: "Medicine",
          degree: "MBBS",
          doctorClass: "A",
          territoryId: t1.id,
          chambers: [{ name: "Chamber", ...CHAMBER }],
        }),
        meta,
      )
    ).id;
    const productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "CNT1", name: "Count drug", price: "1" }),
        meta,
      )
    ).id;
    const batch = async (no: string) =>
      (
        await createBatch(
          pm,
          batchInputSchema.parse({
            productId,
            batchNo: no,
            expiry: addDays(today, 300),
            qtyReceived: 100,
          }),
          meta,
        )
      ).id;
    [b1, b2, b3] = [await batch("CNT-1"), await batch("CNT-2"), await batch("CNT-3")];
    const month = today.slice(0, 7);
    for (const batchId of [b1, b2])
      await allocate(pm, allocationInputSchema.parse({ month, mpoId: m, batchId, qty: 10 }), meta);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "sampleAlert",
    "sampleLedger",
    "sampleCountLine",
    "sampleCount",
    "dcrSample",
    "sampleAllocation",
    "attendance",
    "dcr",
    "sampleBatch",
    "auditLog",
    "doctor",
    "product",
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

describe("misuse alert: too many samples to one doctor", () => {
  it("raises once the doctor reaches the alert share of the monthly limit", async () => {
    await give(5);
    expect(await inTenant(() => listAlerts(am, { status: "OPEN" }))).toHaveLength(0);
    await give(3); // 8 of 10 = 80%
    const [alert] = await inTenant(() => listAlerts(am, { status: "OPEN" }));
    expect(alert).toMatchObject({
      kind: "DOCTOR_EXCESS",
      qty: 8,
      threshold: 8,
      doctor: { id: doctorId },
      mpo: { id: mpo.id },
    });
  });
});

describe("monthly count and approval", () => {
  it("must cover exactly the batches the MPO holds", async () => {
    expect(await reasonOf(count([{ batchId: b1, counted: 10 }]))).toBe("count_incomplete");
    expect(
      await reasonOf(
        count([
          { batchId: b1, counted: 10 },
          { batchId: b2, counted: 2 },
          { batchId: b3, counted: 1 },
        ]),
      ),
    ).toBe("unknown_batch");
  });

  it("shows the difference, goes to the Area Manager, and adjusts the ledger on approval", async () => {
    const first = await count([
      { batchId: b1, counted: 6 },
      { batchId: b2, counted: 2 },
    ]);
    expect(first).toMatchObject({ status: "SUBMITTED", approver: { id: am.id }, mismatch: 4 });
    expect(first.lines.find((l) => l.batch.id === b1)).toMatchObject({
      systemQty: 10,
      countedQty: 6,
      diff: -4,
    });
    expect((await inTenant(() => listCountsToReview(am))).map((c) => c.id)).toContain(first.id);
    expect(await inTenant(() => listCountsToReview(otherAm))).toHaveLength(0);
    expect(
      await reasonOf(
        inTenant(() => decideCount(otherAm, first.id, { decision: "APPROVE", note: "" }, meta)),
      ),
    ).toBe("not_pending");

    // Rejected: nothing moves; the MPO counts again.
    await inTenant(() => decideCount(am, first.id, { decision: "REJECT", note: "recount" }, meta));
    expect(await stock(b1)).toBe(10);
    const again = await count([
      { batchId: b1, counted: 7 },
      { batchId: b2, counted: 2 },
    ]);
    expect(again.id).toBe(first.id);
    const done = await inTenant(() =>
      decideCount(am, again.id, { decision: "APPROVE", note: "" }, meta),
    );
    expect(done.status).toBe("APPROVED");
    expect(await stock(b1)).toBe(7);
    expect(await stock(b2)).toBe(2);
    const adjust = await inTenant(() =>
      db.sampleLedger.findMany({
        where: { countId: again.id },
        select: { batchId: true, qty: true },
      }),
    );
    expect(adjust).toEqual([{ batchId: b1, qty: -3 }]);
    expect(
      await reasonOf(
        count([
          { batchId: b1, counted: 7 },
          { batchId: b2, counted: 2 },
        ]),
      ),
    ).toBe("count_approved");
    expect((await inTenant(() => getMyCount(mpo))).count?.status).toBe("APPROVED");
  });
});

describe("misuse alert: stock mismatch", () => {
  it("is raised for a count off by the threshold, seen only by managers in scope", async () => {
    const open = await inTenant(() => listAlerts(am, { status: "OPEN" }));
    const mismatch = open.find((a) => a.kind === "STOCK_MISMATCH");
    // Last submission was off by 3 (= threshold).
    expect(mismatch).toMatchObject({ qty: 3, threshold: 3, mpo: { id: mpo.id } });
    expect(await inTenant(() => listAlerts(otherAm, { status: "OPEN" }))).toHaveLength(0);
    expect(await inTenant(() => listAlerts(mpo, { status: "OPEN" }))).toHaveLength(0);

    expect(await reasonOf(inTenant(() => resolveAlert(otherAm, mismatch!.id, "x", meta)))).toBe(
      "NOT_FOUND",
    );
    const resolved = await inTenant(() => resolveAlert(am, mismatch!.id, "Talked to MPO", meta));
    expect(resolved).toMatchObject({ status: "RESOLVED", resolved: { note: "Talked to MPO" } });
    expect(await reasonOf(inTenant(() => resolveAlert(am, mismatch!.id, "", meta)))).toBe(
      "not_open",
    );
  });
});
