/**
 * Marketing overview against the real database: detailing, sales and samples of one month per
 * product, limited to the company; a promotion edit keeps the price.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { setPromotion, updateProduct } from "@/modules/products/service";
import { marketingOverview } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const today = dhakaDate(new Date());
const month = today.slice(0, 7);
const tenants: string[] = [];
const product: Record<string, string> = {};
let admin: SessionUser;
const inTenant = <T>(fn: () => Promise<T>, i = 0) => runWithTenant(tenants[i]!, fn);

/** A company with one MPO, two doctors, a focus product (A) and a regular one (B). */
async function company(slug: string) {
  const tenantId = (
    await unscopedDb.tenant.create({ data: { name: slug, slug: `${slug}-${Date.now()}` } })
  ).id;
  tenants.push(tenantId);
  await runWithTenant(tenantId, async () => {
    const node = async (type: "ZONE" | "TERRITORY", parentId?: string) =>
      (
        await db.orgNode.create({
          data: { type, code: type, name: type, parentId },
          select: { id: true },
        })
      ).id;
    const territoryId = await node("TERRITORY", await node("ZONE"));
    const mpoId = (
      await db.user.create({
        data: { name: "Mpo", phone: `+88015${String(Date.now()).slice(-8)}` },
        select: { id: true },
      })
    ).id;
    const [a] = await Promise.all(
      [
        { code: "A", name: "Alpha", isFocus: true },
        { code: "B", name: "Beta" },
      ].map((p) => db.product.create({ data: { ...p, price: "10" }, select: { id: true } })),
    );
    product[`${slug}:A`] = a!.id;
    const doctors = await Promise.all(
      ["D1", "D2"].map((name) =>
        db.doctor.create({
          data: {
            name,
            territoryId,
            degree: "MBBS",
            specialty: "Medicine",
            doctorClass: "A",
            chambers: [],
          },
          select: { id: true },
        }),
      ),
    );
    const visit = (n: number, doctorId: string, at: Date, response: "POSITIVE" | "NEUTRAL") =>
      db.dcr.create({
        data: {
          clientUuid: `v${n}`,
          mpoId,
          doctorId,
          checkInAt: at,
          checkInLat: 23.7,
          checkInLng: 90.4,
          checkInAccuracyM: 10,
          products: {
            create: { tenantId, productId: a!.id, detailed: true, response },
          },
        },
      });
    const now = new Date();
    await visit(1, doctors[0]!.id, now, "POSITIVE");
    await visit(2, doctors[0]!.id, now, "NEUTRAL");
    await visit(3, doctors[1]!.id, now, "POSITIVE");
    await visit(4, doctors[1]!.id, new Date(`${Number(month.slice(0, 4)) - 1}-06-01`), "POSITIVE");
    const batch = (batchNo: string, expiry: string, qtyReceived: number) =>
      db.sampleBatch.create({
        data: { productId: a!.id, batchNo, expiry: new Date(`${expiry}T00:00:00Z`), qtyReceived },
        select: { id: true },
      });
    const good = await batch("G", addDays(today, 300), 100);
    await batch("X", addDays(today, -1), 7);
    await db.sampleAllocation.create({ data: { mpoId, month, productId: a!.id, qty: 30 } });
    const by = { mpoId, batchId: good.id, createdById: mpoId };
    await db.sampleLedger.create({ data: { ...by, type: "ALLOCATE", qty: 30, month } });
    await db.sampleLedger.create({ data: { ...by, type: "ISSUE", qty: -4 } });
  });
}

beforeAll(async () => {
  await company("mkt-one");
  await company("mkt-two");
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = {
    id: someone.id,
    tenantId: tenants[0],
    permissions: [...PERMISSIONS],
  } as unknown as SessionUser;
});

afterAll(async () => {
  for (const tenantId of tenants) {
    for (const m of [
      "sampleLedger",
      "sampleAllocation",
      "sampleBatch",
      "dcrProduct",
      "dcr",
      "doctor",
      "product",
      "auditLog",
      "user",
    ] as const) {
      await (
        unscopedDb[m] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }
      ).deleteMany({ where: { tenantId } });
    }
    for (const type of ["TERRITORY", "ZONE"] as const)
      await unscopedDb.orgNode.deleteMany({ where: { tenantId, type } });
    await unscopedDb.tenant.delete({ where: { id: tenantId } });
  }
});

describe("marketing overview", () => {
  it("counts this month's detailing and samples of this company only", async () => {
    const o = await inTenant(() => marketingOverview(month));
    expect(o.products.map((p) => p.code)).toEqual(["A", "B"]);
    expect(o.products[0]).toMatchObject({
      id: product["mkt-one:A"],
      isFocus: true,
      detailed: 3,
      doctors: 2,
      positivePct: 66.7,
      soldQty: 0,
      soldValue: "0.00",
    });
    expect(o.products[1]).toMatchObject({ detailed: 0, positivePct: null });
    // Beta never had samples, so it is not listed.
    expect(o.samples).toEqual([
      expect.objectContaining({
        code: "A",
        allocated: 30,
        mpos: 1,
        issued: 4,
        held: 26,
        available: 70,
        expired: 7,
      }),
    ]);
  });

  it("changes focus and literature without touching the price", async () => {
    const id = product["mkt-one:A"]!;
    await inTenant(() =>
      updateProduct(
        admin,
        id,
        { code: "A", name: "Alpha", price: "12.50", isFocus: true, literatureUrl: null },
        meta,
      ),
    );
    const after = await inTenant(() =>
      setPromotion(admin, id, { isFocus: false, literatureUrl: "https://example.com/a.pdf" }, meta),
    );
    expect(after).toMatchObject({
      price: "12.50",
      isFocus: false,
      literatureUrl: "https://example.com/a.pdf",
    });
    // Another company's product is not found.
    await expect(
      inTenant(() => setPromotion(admin, id, { isFocus: true, literatureUrl: null }, meta), 1),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
