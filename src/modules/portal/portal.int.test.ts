/**
 * Distributor portal against the real database (npm run test:int). The headline: a distributor
 * sees and can deliver only the orders handed to them, never another distributor's or the depot's
 * own, and loses access the day the link ends.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { isPortalOnly } from "@/lib/rbac";
import { runWithTenant } from "@/lib/tenant-context";
import { linkUser, listPortalUsers, unlinkUser } from "@/modules/distributors/portal-users";
import { dispatchOrder, getOrder, previewDispatch } from "@/modules/orders/processing";
import { listOrders } from "@/modules/orders/service";
import {
  confirmDelivery,
  getPortalSummary,
  listPortalDues,
  listPortalOrders,
  listPortalStock,
} from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, dm: SessionUser, rider: SessionUser, rival: SessionUser;
const ids: Record<string, string> = {};
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
const page = { page: 1, pageSize: 20 };
const orders = (who: SessionUser) => inTenant(() => listPortalOrders(who, page));
const deliver = (who: SessionUser, id: string) =>
  inTenant(() => confirmDelivery(who, id, { receivedBy: "Karim", note: null }, meta));

/** A confirmed order of `qty` units at 10.00 for the pharmacy. */
async function confirmed(pharmacyId: string, qty: number): Promise<string> {
  const o = await db.order.create({
    data: {
      orderNo: randomUUID().slice(0, 12),
      clientUuid: randomUUID(),
      pharmacyId,
      mpoId: ids.mpo,
      depotId: ids.depot,
      territoryId: ids.territory,
      status: "CONFIRMED",
      total: `${qty * 10}.00`,
      creditLimit: "1000.00",
      dueAmount: "0.00",
      orderedAt: new Date(),
    },
    select: { id: true },
  });
  await db.orderItem.create({
    data: {
      orderId: o.id,
      productId: ids.product,
      qty,
      unitPrice: "10.00",
      lineTotal: `${qty * 10}.00`,
    },
  });
  return o.id;
}

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({ data: { name: "Portal test", slug: `portal-${Date.now()}` } })
  ).id;
  await inTenant(async () => {
    const role = await db.role.create({ data: { name: "Distributor" }, select: { id: true } });
    await db.rolePermission.create({
      data: { roleId: role.id, permission: "distributor:portal" },
    });
    const person = async (name: string, withRole = false) => {
      const u = await unscopedDb.user.create({ data: { tenantId, name } });
      if (withRole) await db.userRole.create({ data: { userId: u.id, roleId: role.id } });
      return u.id;
    };
    ids.mpo = await person("MPO");
    admin = {
      id: await person("Admin"),
      tenantId,
      permissions: [...PERMISSIONS],
    } as unknown as SessionUser;
    dm = asRole(await person("DM"), "DEPOT_MANAGER");
    rider = asRole(await person("Rider", true), "DISTRIBUTOR");
    rival = asRole(await person("Rival", true), "DISTRIBUTOR");
    ids.territory = (
      await db.orgNode.create({ data: { type: "TERRITORY", code: "T1", name: "T1" } })
    ).id;
    const depot = async (code: string) =>
      (await db.depot.create({ data: { code, name: code }, select: { id: true } })).id;
    ids.depot = await depot("DHK");
    ids.otherDepot = await depot("CTG");
    await db.depotAssignment.create({
      data: { userId: dm.id, depotId: ids.depot, startDate: dayToDate(addDays(today, -3)) },
    });
    const distributor = async (code: string, depotId: string) =>
      (await db.distributor.create({ data: { code, name: code, depotId }, select: { id: true } }))
        .id;
    ids.d1 = await distributor("D1", ids.depot);
    ids.d2 = await distributor("D2", ids.depot);
    ids.foreign = await distributor("D3", ids.otherDepot);
    const pharmacy = async (name: string) =>
      (
        await db.pharmacy.create({
          data: { name, territoryId: ids.territory, lat: 23.7, lng: 90.4, creditLimit: "1000.00" },
          select: { id: true },
        })
      ).id;
    ids.p1 = await pharmacy("Corner Pharmacy");
    ids.p2 = await pharmacy("Other Pharmacy");
    await db.pharmacy.update({ where: { id: ids.p2 }, data: { dueAmount: "500.00" } });
    ids.product = (
      await db.product.create({
        data: { code: "P1", name: "Napa", price: "10.00" },
        select: { id: true },
      })
    ).id;
    await db.stockItem.create({
      data: {
        depotId: ids.depot,
        productId: ids.product,
        batchNo: "B1",
        expiry: dayToDate(addDays(today, 300)),
        qty: 100,
      },
    });
    await linkUser(dm, ids.d1, rider.id, meta);
    await linkUser(dm, ids.d2, rival.id, meta);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "distributorUser",
    "orderAllocation",
    "orderEvent",
    "orderItem",
    "order",
    "stockMovement",
    "stockItem",
    "distributor",
    "depotAssignment",
    "depot",
    "auditLog",
    "pharmacy",
    "product",
    "userRole",
    "rolePermission",
    "role",
    "user",
    "orgNode",
  ] as const) {
    await (unscopedDb[m] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }).deleteMany(
      { where: w },
    );
  }
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
  await unscopedDb.$disconnect();
});

describe("distributor portal", () => {
  it("offers only the depot's distributors at dispatch and refuses others", async () => {
    const id = await inTenant(() => confirmed(ids.p1, 1));
    const preview = await inTenant(() => previewDispatch(dm, id));
    expect(preview.distributors.map((d) => d.code)).toEqual(["D1", "D2"]);
    const hand = (distributorId: string) =>
      inTenant(() => dispatchOrder(dm, id, { note: null, distributorId }, meta));
    expect(await reasonOf(hand(ids.foreign))).toBe("bad_distributor");
    expect((await inTenant(() => getOrder(dm, id))).status).toBe("CONFIRMED");
    await inTenant(() => db.order.update({ where: { id }, data: { status: "CANCELLED" } }));
  });

  it("shows and delivers only orders handed to the user's own distributor", async () => {
    const [mine, theirs, depots] = await inTenant(async () => [
      await confirmed(ids.p1, 5),
      await confirmed(ids.p2, 3),
      await confirmed(ids.p2, 2),
    ]);
    const dispatch = (id: string, distributorId: string | null) =>
      inTenant(() => dispatchOrder(dm, id, { note: null, distributorId }, meta));
    // Not handed over yet: invisible.
    expect((await orders(rider)).total).toBe(0);
    await dispatch(mine, ids.d1);
    await dispatch(theirs, ids.d2);
    await dispatch(depots, null);

    expect((await orders(rider)).items.map((o) => o.id)).toEqual([mine]);
    expect((await orders(rival)).items.map((o) => o.id)).toEqual([theirs]);
    expect(await reasonOf(deliver(rider, theirs))).toBe("NOT_FOUND");
    expect(await reasonOf(deliver(rider, depots))).toBe("NOT_FOUND");
    expect(
      (await inTenant(() => listPortalStock(rider))).map((r) => [r.batchNo, r.inHand]),
    ).toEqual([["B1", 5]]);

    const done = await deliver(rider, mine);
    expect(done).toMatchObject({ status: "DELIVERED", receivedBy: "Karim" });
    expect(done.deliveredAt).not.toBeNull();
    expect(await reasonOf(deliver(rider, mine))).toBe("wrong_status");

    // The due moved exactly as with a depot delivery; p2's 500 due stays out of sight.
    const dues = await inTenant(() => listPortalDues(rider, { ...page, filter: "all" }));
    expect(dues.items.map((r) => [r.name, r.due, r.deliveredValue])).toEqual([
      ["Corner Pharmacy", "50.00", "50.00"],
    ]);
    expect(dues.totalDue).toBe("50.00");
    const summary = await inTenant(() => getPortalSummary(rider));
    expect(summary).toMatchObject({
      distributor: { code: "D1" },
      toDeliver: { count: 0, value: "0.00" },
      deliveredThisMonth: { count: 1, value: "50.00" },
      due: { pharmacies: 1, total: "50.00" },
    });
    expect((await inTenant(() => listPortalStock(rider)))[0]).toMatchObject({
      inHand: 0,
      deliveredThisMonth: 5,
    });
  });

  it("gives the role nothing outside the portal", async () => {
    expect(isPortalOnly(rider)).toBe(true);
    expect(isPortalOnly(admin)).toBe(false);
    // Even the general list, which its permissions do not open, would be empty for them.
    const general = await inTenant(() => listOrders(rider, { ...page, mine: false }));
    expect(general.total).toBe(0);
  });

  it("ends access with the link, and for an inactive distributor", async () => {
    await inTenant(() =>
      db.distributor.update({ where: { id: ids.d2 }, data: { status: "INACTIVE" } }),
    );
    expect(await reasonOf(orders(rival))).toBe("not_linked");
    const { users, candidates } = await inTenant(() => listPortalUsers(dm, ids.d1));
    expect(users.map((u) => u.user.name)).toEqual(["Rider"]);
    expect(candidates).toEqual([]); // Rival still has an open link
    expect(await reasonOf(inTenant(() => linkUser(dm, ids.d1, ids.mpo, meta)))).toBe(
      "not_eligible",
    );
    expect(await reasonOf(inTenant(() => linkUser(dm, ids.d1, rival.id, meta)))).toBe(
      "already_linked",
    );
    await inTenant(() => unlinkUser(dm, users[0].id, meta));
    expect(await reasonOf(orders(rider))).toBe("not_linked");
  });

  it("lets a depot manager manage only their own depot's distributors", async () => {
    expect(await reasonOf(inTenant(() => linkUser(dm, ids.foreign, rider.id, meta)))).toBe(
      "NOT_FOUND",
    );
  });
});
