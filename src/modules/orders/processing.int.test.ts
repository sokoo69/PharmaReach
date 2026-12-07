/**
 * Depot order processing against the real database (npm run test:int). The headlines: approval
 * re-checks credit (approved, undelivered orders count), dispatch takes the earliest-expiring
 * batches and deducts stock in one transaction (all or nothing), and delivery adds to the due.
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
import { receiveInputSchema } from "@/modules/inventory/schema";
import { receiveStock } from "@/modules/inventory/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { pharmacyInputSchema } from "@/modules/pharmacies/schema";
import { createPharmacy } from "@/modules/pharmacies/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createUser } from "@/modules/users/account-service";
import {
  approveOrder,
  deliverOrder,
  dispatchOrder,
  getOrder,
  previewDispatch,
  rejectOrder,
} from "./processing";
import { orderInputSchema } from "./schema";
import { createOrder } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const PLACE = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser,
  mpo: SessionUser,
  dm: SessionUser,
  otherDm: SessionUser,
  areaManager: SessionUser,
  accounts: SessionUser;
let depot = "",
  pharmacyId = "",
  productId = "",
  soonBatch = "",
  lateBatch = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
/** A new order of `qty` units at 10.00 each. */
const newOrder = (qty: number) =>
  inTenant(() =>
    createOrder(
      mpo,
      orderInputSchema.parse({
        clientUuid: randomUUID(),
        pharmacyId,
        items: [{ productId, qty }],
      }),
      meta,
    ),
  ).then((o) => o.id);
const approve = (who: SessionUser, id: string, overrideCredit = false) =>
  inTenant(() => approveOrder(who, id, { note: null, overrideCredit }, meta));
const dispatch = (who: SessionUser, id: string) =>
  inTenant(() => dispatchOrder(who, id, { note: "CH-1" }, meta));
const qtyOf = (stockItemId: string) =>
  inTenant(() => db.stockItem.findFirstOrThrow({ where: { id: stockItemId } })).then((s) => s.qty);
const pharmacyDue = () =>
  inTenant(() => db.pharmacy.findFirstOrThrow({ where: { id: pharmacyId } })).then((p) =>
    p.dueAmount.toFixed(2),
  );
/** Clears approved orders so each case starts with only the pharmacy's due on its credit. */
const closeOpen = () =>
  inTenant(() =>
    db.order.updateMany({
      where: { status: { in: ["PENDING", "CREDIT_HOLD", "CONFIRMED"] } },
      data: { status: "CANCELLED" },
    }),
  );

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Order processing test", slug: `order-proc-${Date.now()}` },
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
    const area = (await node("AREA", "A", r.id)).id;
    const territory = (await node("TERRITORY", "T1", area)).id;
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
    const ids = {
      mpo: await person("MPO"),
      dm: await person("DM"),
      otherDm: await person("Other DM"),
      am: await person("AM"),
      acc: await person("Accounts"),
    };
    const start = addDays(today, -3);
    await assign(admin, ids.mpo, { kind: "TERRITORY", nodeId: territory, startDate: start }, meta);
    await assign(admin, ids.am, { kind: "MANAGER", nodeId: area, startDate: start }, meta);
    mpo = asRole(ids.mpo, "MPO");
    dm = asRole(ids.dm, "DEPOT_MANAGER");
    otherDm = asRole(ids.otherDm, "DEPOT_MANAGER");
    areaManager = asRole(ids.am, "AREA_MANAGER");
    accounts = asRole(ids.acc, "ACCOUNTS_HR");
    depot = (await createDepot(admin, depotInputSchema.parse({ code: "DHK", name: "Dhaka" }), meta))
      .id;
    const other = (
      await createDepot(admin, depotInputSchema.parse({ code: "CTG", name: "Ctg" }), meta)
    ).id;
    await assignToDepot(admin, depot, { userId: ids.dm, startDate: start }, meta);
    await assignToDepot(admin, other, { userId: ids.otherDm, startDate: start }, meta);
    await setCoverage(admin, depot, { nodeIds: [area] }, meta);
    pharmacyId = (
      await createPharmacy(
        admin,
        pharmacyInputSchema.parse({ name: "Corner Pharmacy", ...PLACE, territoryId: territory }),
        meta,
      )
    ).id;
    await db.pharmacy.update({
      where: { id: pharmacyId },
      data: { creditLimit: "1000.00", dueAmount: "0.00" },
    });
    productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "PRC1", name: "Proc drug", price: "10.00" }),
        meta,
      )
    ).id;
    const receive = async (batchNo: string, days: number, qty: number) =>
      (
        await receiveStock(
          admin,
          receiveInputSchema.parse({
            depotId: depot,
            productId,
            batchNo,
            expiry: addDays(today, days),
            qty,
          }),
          meta,
        )
      ).id;
    lateBatch = await receive("LATE", 400, 10);
    soonBatch = await receive("SOON", 100, 3);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "orderAllocation",
    "orderEvent",
    "orderItem",
    "order",
    "stockMovement",
    "stockItem",
    "depotCoverage",
    "depotAssignment",
    "depot",
    "auditLog",
    "pharmacy",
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

describe("approval", () => {
  it("approves within credit and records the timeline", async () => {
    await closeOpen();
    const id = await newOrder(5);
    const o = await approve(dm, id);
    expect(o.status).toBe("CONFIRMED");
    expect(o.events.map((e) => e.status)).toEqual(["PENDING", "CONFIRMED"]);
  });

  it("counts approved, undelivered orders; only credit managers may override", async () => {
    await closeOpen();
    await approve(dm, await newOrder(60)); // 600 of 1000 used
    const second = await newOrder(50); // 500 > 400 left
    expect(await reasonOf(approve(dm, second))).toBe("over_credit_limit");
    expect(await reasonOf(approve(dm, second, true))).toBe("over_credit_limit");
    expect((await approve(accounts, second, true)).status).toBe("CONFIRMED");
  });

  it("lets the area manager approve by territory, but not another depot's manager", async () => {
    await closeOpen();
    const id = await newOrder(1);
    expect(await reasonOf(approve(otherDm, id))).toBe("NOT_FOUND");
    expect((await approve(areaManager, id)).status).toBe("CONFIRMED");
    // Dispatch is the depot's job.
    expect(await reasonOf(dispatch(areaManager, id))).not.toBe("ok");
  });

  it("rejects with a reason, after which nothing else is allowed", async () => {
    await closeOpen();
    const id = await newOrder(1);
    const o = await inTenant(() => rejectOrder(dm, id, { reason: "Pharmacy closed" }, meta));
    expect(o.status).toBe("REJECTED");
    expect(o.events.at(-1)?.note).toBe("Pharmacy closed");
    expect(await reasonOf(approve(dm, id))).toBe("wrong_status");
  });
});

describe("dispatch and delivery", () => {
  it("refuses dispatch before approval", async () => {
    await closeOpen();
    expect(await reasonOf(dispatch(dm, await newOrder(1)))).toBe("wrong_status");
  });

  it("takes the earliest expiry first and deducts stock in one go", async () => {
    await closeOpen();
    const id = await newOrder(5);
    await approve(dm, id);
    const preview = await inTenant(() => previewDispatch(dm, id));
    expect(preview.picks.map((p) => [p.batchNo, p.qty])).toEqual([
      ["SOON", 3],
      ["LATE", 2],
    ]);
    const o = await dispatch(dm, id);
    expect(o.status).toBe("DISPATCHED");
    expect(o.allocations.map((a) => [a.batchNo, a.qty])).toEqual([
      ["SOON", 3],
      ["LATE", 2],
    ]);
    expect([await qtyOf(soonBatch), await qtyOf(lateBatch)]).toEqual([0, 8]);
    const moves = await inTenant(() =>
      db.stockMovement.findMany({ where: { type: "DISPATCH", reference: o.orderNo } }),
    );
    expect(moves.map((m) => m.qty).sort()).toEqual([-2, -3]);
    expect(await reasonOf(dispatch(dm, id))).toBe("wrong_status");

    const dueBefore = await pharmacyDue();
    const delivered = await inTenant(() =>
      deliverOrder(dm, id, { receivedBy: "Rahim (owner)", note: null }, meta),
    );
    expect(delivered.status).toBe("DELIVERED");
    expect(delivered.receivedBy).toBe("Rahim (owner)");
    expect(delivered.events.map((e) => e.status)).toEqual([
      "PENDING",
      "CONFIRMED",
      "DISPATCHED",
      "DELIVERED",
    ]);
    expect(Number(await pharmacyDue()) - Number(dueBefore)).toBeCloseTo(50);
  });

  it("changes nothing when stock is short", async () => {
    await closeOpen();
    const id = await newOrder(9); // 8 usable left
    await approve(dm, id);
    expect((await inTenant(() => previewDispatch(dm, id))).short).toEqual([
      expect.objectContaining({ need: 9, have: 8 }),
    ]);
    expect(await reasonOf(dispatch(dm, id))).toBe("insufficient_stock");
    expect(await qtyOf(lateBatch)).toBe(8);
    expect((await inTenant(() => getOrder(dm, id))).status).toBe("CONFIRMED");
  });

  it("only the order's depot can dispatch", async () => {
    await closeOpen();
    const id = await newOrder(1);
    await approve(dm, id);
    expect(await reasonOf(dispatch(otherDm, id))).toBe("NOT_FOUND");
  });
});
