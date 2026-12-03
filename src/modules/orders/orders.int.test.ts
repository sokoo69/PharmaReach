/**
 * Pharmacy order taking against the real database (npm run test:int). The headlines: an order goes
 * to the depot covering the pharmacy's territory (nearest unit up the tree), is stored once however
 * often the phone sends it, and is held when it goes over the pharmacy's credit limit.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { depotInputSchema } from "@/modules/depots/schema";
import { assignToDepot, createDepot, setCoverage } from "@/modules/depots/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { pharmacyInputSchema } from "@/modules/pharmacies/schema";
import { createPharmacy } from "@/modules/pharmacies/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { processBatch } from "@/modules/sync/service";
import { createUser } from "@/modules/users/account-service";
import { orderInputSchema, orderListQuerySchema } from "./schema";
import { createOrder, listOrders } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const PLACE = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, otherMpo: SessionUser, dm: SessionUser;
let area = "",
  territory = "",
  depotA = "",
  depotT = "",
  pharmacyId = "",
  otherPharmacyId = "",
  p1 = "",
  p2 = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const input = (items: { productId: string; qty: number }[], ph = pharmacyId, uuid = randomUUID()) =>
  orderInputSchema.parse({ clientUuid: uuid, pharmacyId: ph, items });
const order = (who: SessionUser, data: ReturnType<typeof input>) =>
  inTenant(() => createOrder(who, data, meta));
const list = (who: SessionUser) =>
  inTenant(() => listOrders(who, orderListQuerySchema.parse({ pageSize: "100" })));
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Order test", slug: `order-test-${Date.now()}` },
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
    area = (await node("AREA", "A", r.id)).id;
    territory = (await node("TERRITORY", "T1", area)).id;
    const t2 = (await node("TERRITORY", "T2", area)).id;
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
    const [m1, m2, d] = [await person("MPO 1"), await person("MPO 2"), await person("DM")];
    const start = addDays(today, -3);
    await assign(admin, m1, { kind: "TERRITORY", nodeId: territory, startDate: start }, meta);
    await assign(admin, m2, { kind: "TERRITORY", nodeId: t2, startDate: start }, meta);
    mpo = asRole(m1, "MPO");
    otherMpo = asRole(m2, "MPO");
    dm = asRole(d, "DEPOT_MANAGER");
    depotA = (
      await createDepot(admin, depotInputSchema.parse({ code: "AREA", name: "Area depot" }), meta)
    ).id;
    depotT = (
      await createDepot(admin, depotInputSchema.parse({ code: "TER", name: "Ter depot" }), meta)
    ).id;
    await assignToDepot(admin, depotT, { userId: d, startDate: start }, meta);
    const pharmacy = async (name: string, territoryId: string) =>
      (
        await createPharmacy(
          admin,
          pharmacyInputSchema.parse({ name, ...PLACE, territoryId }),
          meta,
        )
      ).id;
    pharmacyId = await pharmacy("Corner Pharmacy", territory);
    otherPharmacyId = await pharmacy("Far Pharmacy", t2);
    await db.pharmacy.update({
      where: { id: pharmacyId },
      data: { creditLimit: "100.00", dueAmount: "50.00" },
    });
    const product = async (code: string, price: string) =>
      (await createProduct(admin, productInputSchema.parse({ code, name: code, price }), meta)).id;
    p1 = await product("ORD1", "12.50");
    p2 = await product("ORD2", "3.33");
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "orderItem",
    "order",
    "syncOp",
    "depotCoverage",
    "depotAssignment",
    "depot",
    "auditLog",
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

describe("pharmacy orders", () => {
  it("refuses an order when no depot serves the territory", async () => {
    expect(await reasonOf(order(mpo, input([{ productId: p2, qty: 1 }])))).toBe("no_depot");
  });

  it("routes to the nearest covering depot up the tree", async () => {
    await inTenant(() => setCoverage(admin, depotA, { nodeIds: [area] }, meta));
    const viaArea = await order(mpo, input([{ productId: p2, qty: 1 }]));
    expect(viaArea.depot.id).toBe(depotA);
    await inTenant(() => setCoverage(admin, depotT, { nodeIds: [territory] }, meta));
    const viaTerritory = await order(mpo, input([{ productId: p2, qty: 1 }]));
    expect(viaTerritory.depot.id).toBe(depotT);
    // A unit belongs to one depot.
    expect(
      await reasonOf(
        inTenant(() => setCoverage(admin, depotA, { nodeIds: [area, territory] }, meta)),
      ),
    ).toBe("node_taken");
  });

  it("prices on the server, exactly, and snapshots credit", async () => {
    const o = await order(
      mpo,
      input([
        { productId: p1, qty: 2 },
        { productId: p2, qty: 3 },
      ]),
    );
    expect(o.total).toBe("34.99"); // 25.00 + 9.99
    expect(o.items.map((i) => [i.code, i.unitPrice, i.lineTotal])).toEqual([
      ["ORD1", "12.50", "25.00"],
      ["ORD2", "3.33", "9.99"],
    ]);
    expect([o.creditLimit, o.dueAmount, o.status]).toEqual(["100.00", "50.00", "PENDING"]);
  });

  it("holds an order over the credit limit", async () => {
    const o = await order(mpo, input([{ productId: p1, qty: 5 }])); // 62.50 > 100 − 50
    expect(o.status).toBe("CREDIT_HOLD");
  });

  it("stores an order once however often it is sent", async () => {
    const data = input([{ productId: p2, qty: 2 }]);
    // Sequential: the local dev database serves one connection (see the samples race test).
    const a = await order(mpo, data);
    const b = await order(mpo, data);
    const c = await order(mpo, { ...data, note: "changed on resend" });
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(await inTenant(() => db.order.count({ where: { clientUuid: data.clientUuid } }))).toBe(
      1,
    );
  });

  it("refuses blocked pharmacies, products no longer sold, and pharmacies out of territory", async () => {
    expect(await reasonOf(order(otherMpo, input([{ productId: p2, qty: 1 }])))).toBe("not_found");
    await inTenant(() =>
      db.pharmacy.update({ where: { id: pharmacyId }, data: { status: "BLOCKED" } }),
    );
    expect(await reasonOf(order(mpo, input([{ productId: p2, qty: 1 }])))).toBe(
      "pharmacy_not_active",
    );
    await inTenant(() =>
      db.pharmacy.update({ where: { id: pharmacyId }, data: { status: "ACTIVE" } }),
    );
    const gone = await inTenant(() =>
      createProduct(
        admin,
        productInputSchema.parse({ code: "GONE", name: "Gone", price: "1" }),
        meta,
      ),
    );
    await inTenant(() =>
      db.product.update({ where: { id: gone.id }, data: { deletedAt: new Date() } }),
    );
    expect(await reasonOf(order(mpo, input([{ productId: gone.id, qty: 1 }])))).toBe(
      "product_unavailable",
    );
  });

  it("shows orders by territory to MPOs and by depot to the Depot Manager", async () => {
    const mine = await list(mpo);
    expect(mine.total).toBeGreaterThan(0);
    expect((await list(otherMpo)).total).toBe(0);
    const depotSide = await list(dm);
    expect(depotSide.items.every((o) => o.depot.id === depotT)).toBe(true);
    expect(depotSide.total).toBe(mine.items.filter((o) => o.depot.id === depotT).length);
    expect(otherPharmacyId).toBeTruthy();
  });

  it("takes orders through the offline sync queue, idempotently", async () => {
    const op = {
      opId: randomUUID(),
      at: new Date().toISOString(),
      type: "order.create",
      payload: { clientUuid: randomUUID(), pharmacyId, items: [{ productId: p2, qty: 4 }] },
    };
    const [first] = await inTenant(() => processBatch(mpo, [op], new Map(), meta));
    expect(first.status).toBe("applied");
    const [again] = await inTenant(() => processBatch(mpo, [op], new Map(), meta));
    expect(again.status).toBe("duplicate");
    // A refused order retried under a new opId (the phone does this) is still stored once.
    const [retry] = await inTenant(() =>
      processBatch(mpo, [{ ...op, opId: randomUUID() }], new Map(), meta),
    );
    expect(retry.status).toBe("applied");
    expect(
      await inTenant(() => db.order.count({ where: { clientUuid: op.payload.clientUuid } })),
    ).toBe(1);
  });
});
