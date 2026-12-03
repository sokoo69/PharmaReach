/**
 * Sample batches and allocation against the real database (npm run test:int).
 * Throwaway tenant; everything it creates is removed afterwards.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createUser } from "@/modules/users/account-service";
import { allocationInputSchema, batchInputSchema } from "./schema";
import {
  allocate,
  createBatch,
  getMpoStock,
  listAllocations,
  listBatches,
  updateBatch,
} from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
let tenantId = "";
let pm: SessionUser, am: SessionUser, mpo: SessionUser, otherMpo: SessionUser;
let productId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const today = dhakaDate(new Date());
const month = today.slice(0, 7);
const as = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
const reasonOf = async (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string; message?: string }) => {
      if (process.env.DEBUG_RACE) console.log("RACE ERROR", e.code, e.message);
      return e.details?.reason ?? e.code;
    },
  );

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Samples test", slug: `samples-test-${Date.now()}` },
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
    const t2 = await node("TERRITORY", "T2", a2.id);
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
    const start = addDays(today, -3);
    const [m1, m2, a] = [await person("MPO One"), await person("MPO Two"), await person("AM One")];
    await assign(admin, m1, { kind: "TERRITORY", nodeId: t1.id, startDate: start }, meta);
    await assign(admin, m2, { kind: "TERRITORY", nodeId: t2.id, startDate: start }, meta);
    await assign(admin, a, { kind: "MANAGER", nodeId: a1.id, startDate: start }, meta);
    pm = as(someone.id, "PRODUCT_MANAGER");
    am = as(a, "AREA_MANAGER");
    mpo = as(m1, "MPO");
    otherMpo = as(m2, "MPO");
    productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "SMP1", name: "Sample drug", price: "1" }),
        meta,
      )
    ).id;
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "sampleLedger",
    "sampleAllocation",
    "sampleBatch",
    "auditLog",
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

const newBatch = (batchNo: string, qtyReceived: number, expiry = addDays(today, 200)) =>
  inTenant(() =>
    createBatch(pm, batchInputSchema.parse({ productId, batchNo, expiry, qtyReceived }), meta),
  );
const give = (actor: SessionUser, mpoId: string, batchId: string, qty: number) =>
  inTenant(() =>
    allocate(actor, allocationInputSchema.parse({ month, mpoId, batchId, qty }), meta),
  );

describe("sample batches and allocation", () => {
  it("allocates from a batch and never beyond what it has", async () => {
    const b = await newBatch("B-100", 100);
    await give(pm, mpo.id, b.id, 60);
    expect(await reasonOf(give(pm, mpo.id, b.id, 41))).toBe("insufficient_stock");
    await give(pm, mpo.id, b.id, 40);
    const [dto] = (await inTenant(() => listBatches())).filter((x) => x.id === b.id);
    expect(dto).toMatchObject({ qtyReceived: 100, qtyOut: 100, qtyAvailable: 0 });
    expect(
      await reasonOf(
        inTenant(() => updateBatch(pm, b.id, { expiry: dto.expiry, qtyReceived: 99 }, meta)),
      ),
    ).toBe("below_allocated");
  });

  it("does not let two simultaneous allocations over-allocate a batch", async () => {
    const b = await newBatch("B-RACE", 40);
    const results = await Promise.all([25, 25].map((q) => reasonOf(give(pm, mpo.id, b.id, q))));
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.find((r) => r !== "ok")).toMatch(/insufficient_stock|retry/);
    const [dto] = (await inTenant(() => listBatches())).filter((x) => x.id === b.id);
    expect(dto.qtyOut).toBe(25);
  });

  it("refuses expired batches and closed months", async () => {
    const old = await newBatch("B-OLD", 10, today);
    expect(await reasonOf(give(pm, mpo.id, old.id, 1))).toBe("batch_expired");
    const fresh = await newBatch("B-NEW", 10);
    const past = addDays(`${month}-01`, -1).slice(0, 7);
    expect(
      await reasonOf(
        inTenant(() =>
          allocate(
            pm,
            allocationInputSchema.parse({ month: past, mpoId: mpo.id, batchId: fresh.id, qty: 1 }),
            meta,
          ),
        ),
      ),
    ).toBe("month_closed");
  });

  it("limits area managers to their own MPOs", async () => {
    const b = await newBatch("B-AM", 10);
    await give(am, mpo.id, b.id, 3);
    expect(await reasonOf(give(am, otherMpo.id, b.id, 3))).toBe("NOT_FOUND");
    expect(
      (await inTenant(() => listAllocations(am, { month }))).every((r) => r.mpo.id === mpo.id),
    ).toBe(true);
  });

  it("shows the MPO their own stock and monthly allocation, and keeps it private", async () => {
    const stock = await inTenant(() => getMpoStock(mpo, mpo.id));
    const inHand = stock.lines.reduce((n, l) => n + l.qty, 0);
    const ledger = await inTenant(() =>
      db.sampleLedger.aggregate({ where: { mpoId: mpo.id }, _sum: { qty: true } }),
    );
    expect(inHand).toBe(ledger._sum.qty);
    expect(stock.allocated).toEqual([
      { product: expect.objectContaining({ id: productId }), qty: inHand },
    ]);
    expect(await reasonOf(inTenant(() => getMpoStock(otherMpo, mpo.id)))).toBe("NOT_FOUND");
    expect((await inTenant(() => getMpoStock(am, mpo.id))).lines.length).toBeGreaterThan(0);
  });
});
