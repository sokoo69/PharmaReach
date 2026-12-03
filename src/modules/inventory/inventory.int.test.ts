/**
 * Depots, distributors and depot stock against the real database (npm run test:int). The headline:
 * a Depot Manager sees and changes only their own depot. Throwaway tenant, removed afterwards.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate, dayToDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { depotInputSchema } from "@/modules/depots/schema";
import {
  assignToDepot,
  createDepot,
  deleteDepot,
  getDepot,
  listDepots,
} from "@/modules/depots/service";
import { distributorInputSchema, distributorListQuerySchema } from "@/modules/distributors/schema";
import { createDistributor, listDistributors } from "@/modules/distributors/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createUser } from "@/modules/users/account-service";
import { adjustInputSchema, receiveInputSchema, stockListQuerySchema } from "./schema";
import { adjustStock, listMovements, listStock, receiveStock } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const today = dhakaDate(new Date());
const later = addDays(today, 400);
let tenantId = "";
let admin: SessionUser, dmA: SessionUser, dmB: SessionUser;
let d1 = "",
  d2 = "",
  productId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string; field?: string }; code?: string }) =>
      e.details?.reason ?? e.details?.field ?? e.code,
  );
const as = (id: string) =>
  ({
    id,
    tenantId,
    permissions: [...SYSTEM_ROLES.DEPOT_MANAGER.permissions],
  }) as unknown as SessionUser;
const receive = (
  actor: SessionUser,
  depotId: string,
  batchNo: string,
  qty: number,
  expiry = later,
) =>
  inTenant(() =>
    receiveStock(
      actor,
      receiveInputSchema.parse({ depotId, productId, batchNo, expiry, qty }),
      meta,
    ),
  );
const stock = (actor: SessionUser, q: Record<string, string> = {}) =>
  inTenant(() => listStock(actor, stockListQuerySchema.parse(q)));

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Depot test", slug: `depot-test-${Date.now()}` },
    })
  ).id;
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = { id: someone.id, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
  await inTenant(async () => {
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88019${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    const [a, b] = [await person("DM North"), await person("DM South")];
    dmA = as(a);
    dmB = as(b);
    d1 = (
      await createDepot(admin, depotInputSchema.parse({ code: "dhk", name: "Dhaka depot" }), meta)
    ).id;
    d2 = (
      await createDepot(admin, depotInputSchema.parse({ code: "ctg", name: "Ctg depot" }), meta)
    ).id;
    const start = addDays(today, -3);
    await assignToDepot(admin, d1, { userId: a, startDate: start }, meta);
    await assignToDepot(admin, d2, { userId: b, startDate: start }, meta);
    productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "INV1", name: "Stock drug", price: "12.50" }),
        meta,
      )
    ).id;
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "stockMovement",
    "stockItem",
    "distributor",
    "depotAssignment",
    "depot",
    "auditLog",
    "product",
    "user",
  ] as const) {
    await (unscopedDb[m] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }).deleteMany(
      { where: w },
    );
  }
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("Depot Manager sees only own depot", () => {
  it("lists and opens only the assigned depot", async () => {
    expect((await inTenant(() => listDepots(dmA))).map((d) => d.id)).toEqual([d1]);
    expect(await reasonOf(inTenant(() => getDepot(dmA, d2)))).toBe("NOT_FOUND");
    expect((await inTenant(() => listDepots(admin))).map((d) => d.code)).toEqual(["CTG", "DHK"]);
    const [own] = await inTenant(() => listDepots(dmA));
    expect(own.staff.map((s) => s.user.id)).toEqual([dmA.id]);
  });

  it("receives only into own depot, and sees only own stock", async () => {
    expect(await reasonOf(receive(dmA, d2, "B-1", 10))).toBe("depotId");
    await receive(dmA, d1, "b-1", 10);
    await receive(dmB, d2, "C-1", 7);
    expect((await stock(dmA)).items.map((i) => i.depot.id)).toEqual([d1]);
    expect((await stock(dmB)).items.map((i) => i.batchNo)).toEqual(["C-1"]);
    // A filter for another depot matches nothing rather than leaking.
    expect((await stock(dmA, { depotId: d2 })).total).toBe(0);
    expect((await stock(admin)).units).toBe(17);
  });
});

describe("stock receive and adjustment", () => {
  it("adds receipts of the same batch to one line, and records each", async () => {
    const line = await receive(dmA, d1, "B-1", 5);
    expect(line).toMatchObject({ batchNo: "B-1", qty: 15, state: "ok" });
    const moves = await inTenant(() => listMovements(dmA, line.id));
    expect(moves.map((m) => [m.type, m.qty])).toEqual([
      ["RECEIVE", 5],
      ["RECEIVE", 10],
    ]);
  });

  it("refuses an expired batch and a second expiry for the same batch", async () => {
    expect(await reasonOf(receive(dmA, d1, "B-OLD", 5, today))).toBe("batch_expired");
    expect(await reasonOf(receive(dmA, d1, "B-1", 5, addDays(later, 1)))).toBe("expiry_mismatch");
  });

  it("adjusts with a reason and never below zero", async () => {
    const [line] = (await stock(dmA, { q: "B-1" })).items;
    const adjust = (actor: SessionUser, delta: number, reason = "DAMAGED", note?: string) =>
      inTenant(() =>
        adjustStock(actor, line.id, adjustInputSchema.parse({ delta, reason, note }), meta),
      );
    expect(await reasonOf(adjust(dmA, -16))).toBe("below_zero");
    expect(await reasonOf(adjust(dmB, -1))).toBe("NOT_FOUND");
    expect(adjustInputSchema.safeParse({ delta: 1, reason: "OTHER" }).success).toBe(false);
    expect((await adjust(dmA, -3)).qty).toBe(12);
    expect((await adjust(dmA, -12, "COUNT_CORRECTION")).state).toBe("out_of_stock");
    // Empty lines are hidden unless asked for.
    expect((await stock(dmA)).items.find((i) => i.id === line.id)).toBeUndefined();
    expect((await stock(dmA, { state: "out_of_stock" })).items.map((i) => i.id)).toEqual([line.id]);
    // The database refuses negative stock too.
    await expect(
      inTenant(() => db.stockItem.update({ where: { id: line.id }, data: { qty: -1 } })),
    ).rejects.toThrow();
  });

  it("two first receipts of a new batch at once both count", async () => {
    await Promise.all([receive(dmA, d1, "B-NEW", 4), receive(dmA, d1, "B-NEW", 6)]);
    expect((await stock(dmA, { q: "B-NEW" })).items[0].qty).toBe(10);
  });

  it("filters by expiry state", async () => {
    await inTenant(() =>
      db.stockItem.createMany({
        data: [
          {
            depotId: d1,
            productId,
            batchNo: "B-SOON",
            expiry: dayToDate(addDays(today, 30)),
            qty: 3,
          },
          {
            depotId: d1,
            productId,
            batchNo: "B-GONE",
            expiry: dayToDate(addDays(today, -1)),
            qty: 2,
          },
        ],
      }),
    );
    expect((await stock(dmA, { state: "near_expiry" })).items.map((i) => i.batchNo)).toEqual([
      "B-SOON",
    ]);
    expect((await stock(dmA, { state: "expired" })).items.map((i) => i.batchNo)).toEqual([
      "B-GONE",
    ]);
  });
});

describe("distributors", () => {
  it("are created in and listed for the manager's own depot only", async () => {
    const make = (actor: SessionUser, code: string, depotId: string) =>
      inTenant(() =>
        createDistributor(
          actor,
          distributorInputSchema.parse({
            code,
            name: `Dist ${code}`,
            depotId,
            phone: "01712345678",
          }),
          meta,
        ),
      );
    expect(await make(dmA, "d-1", d1)).toMatchObject({ code: "D-1", phone: "+8801712345678" });
    expect(await reasonOf(make(dmA, "d-2", d2))).toBe("depotId");
    await make(dmB, "d-3", d2);
    expect(await reasonOf(make(dmB, "d-3", d2))).toBe("code_taken");
    const list = (actor: SessionUser) =>
      inTenant(() => listDistributors(actor, distributorListQuerySchema.parse({})));
    expect((await list(dmA)).items.map((d) => d.code)).toEqual(["D-1"]);
    expect((await list(admin)).total).toBe(2);
    expect(await reasonOf(inTenant(() => deleteDepot(admin, d2, meta)))).toBe("depot_in_use");
  });
});

describe("depot assignments are effective-dated", () => {
  it("moving a manager closes the old row and opens a new one", async () => {
    await inTenant(() => assignToDepot(admin, d2, { userId: dmA.id, startDate: today }, meta));
    const rows = await inTenant(() =>
      db.depotAssignment.findMany({
        where: { userId: dmA.id },
        select: { depotId: true, endDate: true },
        orderBy: { startDate: "asc" },
      }),
    );
    expect(rows.map((r) => [r.depotId, r.endDate !== null])).toEqual([
      [d1, true],
      [d2, false],
    ]);
    expect((await inTenant(() => listDepots(dmA))).map((d) => d.id)).toEqual([d2]);
    expect(
      await reasonOf(
        inTenant(() => assignToDepot(admin, d2, { userId: dmA.id, startDate: today }, meta)),
      ),
    ).toBe("already_assigned");
  });
});
