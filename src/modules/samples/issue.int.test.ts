/**
 * Giving samples on a visit, against the real database (npm run test:int). The headline: a sample
 * the MPO holds none of can never be issued, neither at report save nor at check-out.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
import { pharmacyInputSchema } from "@/modules/pharmacies/schema";
import { createPharmacy } from "@/modules/pharmacies/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createUser } from "@/modules/users/account-service";
import { getDoctorSampleHistory } from "./issue";
import { allocationInputSchema, batchInputSchema } from "./schema";
import { allocate, createBatch } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let pm: SessionUser, mpo: SessionUser;
let doctorA = "",
  doctorB = "",
  pharmacyId = "",
  batchId = "",
  otherBatchId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );

/** Check in at the doctor's chamber, save a report with these samples, and return the visit id. */
async function visit(doctorId: string, samples: { batchId: string; qty: number }[]) {
  return inTenant(async () => {
    const v = await checkIn(
      mpo,
      checkInSchema.parse({ clientUuid: randomUUID(), doctorId, ...CHAMBER, accuracyM: 10 }),
      meta,
    );
    const saved = await reasonOf(
      saveReport(mpo, v.id, reportSchema.parse({ products: [], samples }), meta),
    );
    return { id: v.id, saved };
  });
}
const out = (id: string) => inTenant(() => checkOut(mpo, id, { ...CHAMBER, accuracyM: 10 }, meta));
const stock = (b: string) =>
  inTenant(() =>
    db.sampleLedger.aggregate({ where: { mpoId: mpo.id, batchId: b }, _sum: { qty: true } }),
  ).then((r) => r._sum.qty ?? 0);
/** Closes any visit left open by a failed case, so the next case can check in. */
const closeOpen = () =>
  inTenant(() =>
    db.dcr.updateMany({
      where: { mpoId: mpo.id, checkOutAt: null },
      data: { checkOutAt: new Date() },
    }),
  );

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: {
        name: "Sample issue test",
        slug: `sample-issue-${Date.now()}`,
        settings: { sampleLimitPerDoctorPerMonth: 6 },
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
    const a = await node("AREA", "A", r.id);
    const t = await node("TERRITORY", "T", a.id);
    const m = (
      await createUser(
        admin,
        {
          name: "MPO",
          email: null,
          phone: `+88015${String(Date.now()).slice(-8)}`,
          status: "ACTIVE",
          roleIds: [],
        },
        meta,
      )
    ).user.id;
    await assign(
      admin,
      m,
      { kind: "TERRITORY", nodeId: t.id, startDate: addDays(today, -3) },
      meta,
    );
    mpo = {
      id: m,
      tenantId,
      permissions: [...SYSTEM_ROLES.MPO.permissions],
    } as unknown as SessionUser;
    pm = {
      id: someone.id,
      tenantId,
      permissions: [...SYSTEM_ROLES.PRODUCT_MANAGER.permissions],
    } as unknown as SessionUser;
    const doc = (name: string) =>
      createDoctor(
        admin,
        doctorInputSchema.parse({
          name,
          specialty: "Medicine",
          degree: "MBBS",
          doctorClass: "A",
          territoryId: t.id,
          chambers: [{ name: "Chamber", ...CHAMBER }],
        }),
        meta,
      );
    doctorA = (await doc("Dr Alpha")).id;
    doctorB = (await doc("Dr Beta")).id;
    pharmacyId = (
      await createPharmacy(
        admin,
        pharmacyInputSchema.parse({ name: "Corner Pharmacy", ...CHAMBER, territoryId: t.id }),
        meta,
      )
    ).id;
    const productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "ISS1", name: "Issue drug", price: "1" }),
        meta,
      )
    ).id;
    const batch = (no: string) =>
      createBatch(
        pm,
        batchInputSchema.parse({
          productId,
          batchNo: no,
          expiry: addDays(today, 300),
          qtyReceived: 100,
        }),
        meta,
      );
    batchId = (await batch("ISS-A")).id;
    otherBatchId = (await batch("ISS-B")).id; // never allocated to the MPO
  });
});

beforeEach(closeOpen);

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "sampleAlert",
    "sampleLedger",
    "dcrSample",
    "sampleAllocation",
    "attendance",
    "dcr",
    "sampleBatch",
    "auditLog",
    "doctor",
    "pharmacy",
    "product",
    "territoryAssignment",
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

describe("giving samples on a visit", () => {
  it("blocks samples the MPO holds none of (zero stock), and writes no ledger row", async () => {
    expect(await stock(batchId)).toBe(0);
    const v = await visit(doctorA, [{ batchId, qty: 1 }]);
    expect(v.saved).toBe("no_stock");
    expect(await inTenant(() => db.sampleLedger.count({ where: { type: "ISSUE" } }))).toBe(0);
  });

  it("blocks at check-out too, even if stock reached zero after the report was saved", async () => {
    await inTenant(() =>
      allocate(
        pm,
        allocationInputSchema.parse({ month: today.slice(0, 7), mpoId: mpo.id, batchId, qty: 3 }),
        meta,
      ),
    );
    const v = await visit(doctorB, [{ batchId, qty: 3 }]);
    expect(v.saved).toBe("ok");
    // Stock drains elsewhere before check-out (e.g. a correction, or another visit synced first).
    await inTenant(() =>
      db.sampleLedger.create({
        data: { mpoId: mpo.id, batchId, type: "ADJUST", qty: -3, createdById: pm.id },
      }),
    );
    expect(await stock(batchId)).toBe(0);
    expect(await reasonOf(out(v.id))).toBe("no_stock");
    const row = await inTenant(() => db.dcr.findFirstOrThrow({ where: { id: v.id } }));
    expect(row.checkOutAt).toBeNull(); // the check-out rolled back with the failed issue
    expect(await inTenant(() => db.sampleLedger.count({ where: { type: "ISSUE" } }))).toBe(0);
  });

  it("issues held samples at check-out, and blocks the next one once stock is used up", async () => {
    await inTenant(() =>
      allocate(
        pm,
        allocationInputSchema.parse({ month: today.slice(0, 7), mpoId: mpo.id, batchId, qty: 4 }),
        meta,
      ),
    );
    const first = await visit(doctorA, [{ batchId, qty: 4 }]);
    expect(first.saved).toBe("ok");
    await out(first.id);
    expect(await stock(batchId)).toBe(0);
    const issued = await inTenant(() =>
      db.sampleLedger.findMany({ where: { type: "ISSUE", dcrId: first.id } }),
    );
    expect(issued).toMatchObject([{ qty: -4, doctorId: doctorA, batchId }]);

    const next = await visit(doctorB, [{ batchId, qty: 1 }]);
    expect(next.saved).toBe("no_stock");
  });

  it("blocks more than held, batches never allocated, and samples on pharmacy visits", async () => {
    await inTenant(() =>
      allocate(
        pm,
        allocationInputSchema.parse({ month: today.slice(0, 7), mpoId: mpo.id, batchId, qty: 2 }),
        meta,
      ),
    );
    expect((await visit(doctorB, [{ batchId, qty: 3 }])).saved).toBe("insufficient_stock");
    await closeOpen();
    expect((await visit(doctorB, [{ batchId: otherBatchId, qty: 1 }])).saved).toBe("no_stock");
    await closeOpen();
    const p = await inTenant(() =>
      checkIn(
        mpo,
        checkInSchema.parse({ clientUuid: randomUUID(), pharmacyId, ...CHAMBER, accuracyM: 10 }),
        meta,
      ),
    );
    expect(
      await reasonOf(
        inTenant(() =>
          saveReport(
            mpo,
            p.id,
            reportSchema.parse({ products: [], samples: [{ batchId, qty: 1 }] }),
            meta,
          ),
        ),
      ),
    ).toBe("samples_doctor_only");
  });

  it("enforces the per-doctor monthly limit (6 here) and shows the doctor's history", async () => {
    await inTenant(() =>
      allocate(
        pm,
        allocationInputSchema.parse({ month: today.slice(0, 7), mpoId: mpo.id, batchId, qty: 10 }),
        meta,
      ),
    );
    // Dr Alpha already got 4 this month; 2 more is exactly the limit, 3 would exceed it.
    expect((await visit(doctorA, [{ batchId, qty: 3 }])).saved).toBe("sample_limit");
    await closeOpen();
    const ok = await visit(doctorA, [{ batchId, qty: 2 }]);
    expect(ok.saved).toBe("ok");
    await out(ok.id);
    const history = await inTenant(() => getDoctorSampleHistory(doctorA));
    expect(history).toMatchObject({ monthTotal: 6, monthlyLimit: 6 });
    expect(history.rows.map((r) => r.qty)).toEqual([2, 4]);
  });
});
