/**
 * Returns, dues and stock alerts against the real database (npm run test:int). Headlines: an
 * approved return credits the due and restocks only GOOD goods, in one transaction; payments
 * lower the due and the statement adds up; the stock-alert scan is idempotent and self-resolving.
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
import { outstandingQuerySchema, paymentInputSchema } from "@/modules/dues/schema";
import { getStatement, listOutstanding, recordPayment } from "@/modules/dues/service";
import { adjustInputSchema, receiveInputSchema } from "@/modules/inventory/schema";
import { adjustStock, receiveStock } from "@/modules/inventory/service";
import { approveOrder, deliverOrder, dispatchOrder } from "@/modules/orders/processing";
import { orderInputSchema } from "@/modules/orders/schema";
import { createOrder } from "@/modules/orders/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { pharmacyInputSchema } from "@/modules/pharmacies/schema";
import { createPharmacy } from "@/modules/pharmacies/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { listStockAlerts, runStockAlerts } from "@/modules/stock-alerts/service";
import { createUser } from "@/modules/users/account-service";
import { returnInputSchema } from "./schema";
import { approveReturn, createReturn, rejectReturn } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const PLACE = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, dm: SessionUser, otherDm: SessionUser;
let accounts: SessionUser;
let depot = "",
  pharmacyId = "",
  productId = "",
  orderId = "",
  stockItemId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
const due = () =>
  inTenant(() => db.pharmacy.findFirstOrThrow({ where: { id: pharmacyId } })).then((p) =>
    p.dueAmount.toFixed(2),
  );
const qtyOf = (id: string) =>
  inTenant(() => db.stockItem.findFirstOrThrow({ where: { id } })).then((s) => s.qty);
const LATER = addDays(today, 400);
const claim = (lines: object[], withOrder = true) =>
  inTenant(() =>
    createReturn(
      mpo,
      returnInputSchema.parse({ pharmacyId, orderId: withOrder ? orderId : null, lines }),
      meta,
    ),
  );

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: {
        name: "Returns test",
        slug: `returns-test-${Date.now()}`,
        settings: { lowStockUnits: 20, nearExpiryDays: 60 },
      },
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
            phone: `+88013${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    const ids = {
      mpo: await person("MPO"),
      dm: await person("DM"),
      other: await person("Other DM"),
      acc: await person("Accounts"),
    };
    const start = addDays(today, -3);
    await assign(admin, ids.mpo, { kind: "TERRITORY", nodeId: territory, startDate: start }, meta);
    mpo = asRole(ids.mpo, "MPO");
    dm = asRole(ids.dm, "DEPOT_MANAGER");
    otherDm = asRole(ids.other, "DEPOT_MANAGER");
    accounts = asRole(ids.acc, "ACCOUNTS_HR");
    depot = (await createDepot(admin, depotInputSchema.parse({ code: "DHK", name: "Dhaka" }), meta))
      .id;
    const other = (
      await createDepot(admin, depotInputSchema.parse({ code: "CTG", name: "Ctg" }), meta)
    ).id;
    await assignToDepot(admin, depot, { userId: ids.dm, startDate: start }, meta);
    await assignToDepot(admin, other, { userId: ids.other, startDate: start }, meta);
    await setCoverage(admin, depot, { nodeIds: [area] }, meta);
    pharmacyId = (
      await createPharmacy(
        admin,
        pharmacyInputSchema.parse({ name: "Corner Pharmacy", ...PLACE, territoryId: territory }),
        meta,
      )
    ).id;
    await db.pharmacy.update({ where: { id: pharmacyId }, data: { creditLimit: "10000.00" } });
    productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "RET1", name: "Return drug", price: "10.00" }),
        meta,
      )
    ).id;
    stockItemId = (
      await receiveStock(
        admin,
        receiveInputSchema.parse({
          depotId: depot,
          productId,
          batchNo: "B1",
          expiry: LATER,
          qty: 100,
        }),
        meta,
      )
    ).id;
    // A delivered order of 20 × 10.00: due becomes 200.00.
    orderId = (
      await createOrder(
        mpo,
        orderInputSchema.parse({
          clientUuid: randomUUID(),
          pharmacyId,
          items: [{ productId, qty: 20 }],
        }),
        meta,
      )
    ).id;
    await approveOrder(dm, orderId, { note: null, overrideCredit: false }, meta);
    await dispatchOrder(dm, orderId, { note: null }, meta);
    await deliverOrder(dm, orderId, { receivedBy: "Owner", note: null }, meta);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "stockAlert",
    "returnLine",
    "returnClaim",
    "payment",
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

describe("returns", () => {
  it("checks condition against expiry and caps quantity at what was delivered", async () => {
    expect(
      await reasonOf(
        claim([{ productId, batchNo: "B1", expiry: today, qty: 1, condition: "GOOD" }]),
      ),
    ).toBe("good_but_expired");
    expect(
      await reasonOf(
        claim([{ productId, batchNo: "B1", expiry: LATER, qty: 21, condition: "DAMAGED" }]),
      ),
    ).toBe("over_returned");
  });

  it("approval credits the due and restocks only GOOD goods, all at once", async () => {
    expect(await due()).toBe("200.00");
    const c = await claim([
      { productId, batchNo: "b1", expiry: LATER, qty: 3, condition: "GOOD" },
      { productId, batchNo: "B1", expiry: LATER, qty: 2, condition: "DAMAGED" },
    ]);
    expect([c.status, c.amount, c.depot.id]).toEqual(["PENDING", "50.00", depot]);
    // Only the pharmacy's depot decides.
    expect(await reasonOf(inTenant(() => approveReturn(otherDm, c.id, { note: null }, meta)))).toBe(
      "NOT_FOUND",
    );
    const before = await qtyOf(stockItemId);
    const done = await inTenant(() => approveReturn(dm, c.id, { note: "checked" }, meta));
    expect(done.status).toBe("APPROVED");
    expect(await qtyOf(stockItemId)).toBe(before + 3);
    expect(await due()).toBe("150.00");
    expect(await reasonOf(inTenant(() => approveReturn(dm, c.id, { note: null }, meta)))).toBe(
      "wrong_status",
    );
    // 5 of 20 used; 16 more is over.
    expect(
      await reasonOf(
        claim([{ productId, batchNo: "B1", expiry: LATER, qty: 16, condition: "DAMAGED" }]),
      ),
    ).toBe("over_returned");
  });

  it("refuses to restock into a batch number with a different expiry, changing nothing", async () => {
    const c = await claim(
      [{ productId, batchNo: "B1", expiry: addDays(LATER, 1), qty: 1, condition: "GOOD" }],
      false,
    );
    const [q, d] = [await qtyOf(stockItemId), await due()];
    expect(await reasonOf(inTenant(() => approveReturn(dm, c.id, { note: null }, meta)))).toBe(
      "batch_expiry_mismatch",
    );
    expect([await qtyOf(stockItemId), await due()]).toEqual([q, d]);
    const rejected = await inTenant(() => rejectReturn(dm, c.id, { reason: "Wrong batch" }, meta));
    expect(rejected.status).toBe("REJECTED");
  });
});

describe("dues", () => {
  it("payments lower the due; the statement adds up from today's due", async () => {
    const start = await due();
    const pay = (amount: string, receivedOn = today) =>
      inTenant(() =>
        recordPayment(
          accounts,
          paymentInputSchema.parse({ pharmacyId, amount, method: "CASH", receivedOn }),
          meta,
        ),
      );
    expect(await reasonOf(pay("10.00", addDays(today, 1)))).toBe("bad_payment_date");
    expect((await pay("40.50")).dueAfter).toBe((Number(start) - 40.5).toFixed(2));
    const s = await inTenant(() => getStatement(accounts, pharmacyId));
    expect(s.entries.map((e) => e.kind)).toEqual(["PAYMENT", "RETURN", "DELIVERY"]);
    expect(s.entries[0].balanceAfter).toBe(await due());
    expect(s.entries.at(-1)?.balanceAfter).toBe("200.00");
    expect(s.pharmacy.lastPayment?.amount).toBe("40.50");
  });

  it("shows outstanding to accounts and the serving depot, not other depots", async () => {
    const q = outstandingQuerySchema.parse({});
    expect((await inTenant(() => listOutstanding(accounts, q))).items.map((p) => p.id)).toEqual([
      pharmacyId,
    ]);
    expect((await inTenant(() => listOutstanding(dm, q))).total).toBe(1);
    expect((await inTenant(() => listOutstanding(otherDm, q))).total).toBe(0);
  });
});

describe("stock alerts", () => {
  it("raises once, resolves when cleared, and stays scoped to the depot", async () => {
    // 100 − 20 + 3 = 83 in date; add a soon-expiring batch and push stock below 20.
    await inTenant(() =>
      receiveStock(
        admin,
        receiveInputSchema.parse({
          depotId: depot,
          productId,
          batchNo: "SOON",
          expiry: addDays(today, 30),
          qty: 5,
        }),
        meta,
      ),
    );
    await inTenant(() =>
      adjustStock(
        admin,
        stockItemId,
        adjustInputSchema.parse({ delta: -80, reason: "DAMAGED" }),
        meta,
      ),
    );
    const first = await inTenant(() => runStockAlerts());
    expect(first).toEqual({ open: 2, raised: 2, resolved: 0 }); // low (8 < 20) + near expiry
    expect((await inTenant(() => runStockAlerts())).raised).toBe(0);
    const kinds = (await inTenant(() => listStockAlerts(dm, {}))).map((a) => a.kind);
    expect(kinds).toEqual(["NEAR_EXPIRY", "LOW_STOCK"]);
    expect(await inTenant(() => listStockAlerts(otherDm, {}))).toEqual([]);

    await inTenant(() =>
      receiveStock(
        admin,
        receiveInputSchema.parse({
          depotId: depot,
          productId,
          batchNo: "B1",
          expiry: LATER,
          qty: 50,
        }),
        meta,
      ),
    );
    expect(await inTenant(() => runStockAlerts())).toEqual({ open: 1, raised: 0, resolved: 1 });
  });
});
