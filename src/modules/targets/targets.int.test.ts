/**
 * Targets and primary sales against the real database (npm run test:int): the month split adds up,
 * one live target per slot, edits re-split, a CSV of distributor invoices is validated and
 * imported by the worker code (never twice), and PRIMARY achievement follows the imported lines.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { IMPORT_COLUMNS } from "@/modules/imports/columns";
import { processImport } from "@/modules/imports/processor";
import { createImport } from "@/modules/imports/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { targetCreateSchema, targetListQuerySchema, targetUpdateSchema } from "./schema";
import { createTarget, deleteTarget, listPrimarySales, listTargets, updateTarget } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const YEAR = 2026;
let tenantId = "";
let admin: SessionUser, nsm: SessionUser, mpo: SessionUser;
let t1 = "",
  t2 = "",
  productId = "";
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
      data: { name: "Targets test", slug: `targets-${Date.now()}` },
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
    const a = await node("AREA", "A", r.id);
    t1 = (await node("TERRITORY", "T1", a.id)).id;
    t2 = (await node("TERRITORY", "T2", a.id)).id;
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88015${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    nsm = asRole(await person("NSM"), "NATIONAL_SALES_MANAGER");
    // The import worker re-loads the uploader's permissions from their roles.
    const role = await db.role.create({ data: { name: "NSM" }, select: { id: true } });
    await db.rolePermission.createMany({
      data: SYSTEM_ROLES.NATIONAL_SALES_MANAGER.permissions.map((permission) => ({
        roleId: role.id,
        permission,
      })),
    });
    await db.userRole.create({ data: { userId: nsm.id, roleId: role.id } });
    const mpoId = await person("MPO");
    await assign(admin, mpoId, { kind: "TERRITORY", nodeId: t1, startDate: `${YEAR}-01-01` }, meta);
    mpo = asRole(mpoId, "MPO");
    productId = (
      await db.product.create({
        data: { code: "NAPA500", name: "Napa 500", price: "1.20" },
        select: { id: true },
      })
    ).id;
    const depot = await db.depot.create({
      data: { code: "DP", name: "Depot" },
      select: { id: true },
    });
    await db.distributor.create({ data: { code: "D-001", name: "Dist One", depotId: depot.id } });
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "salesImport",
    "importJob",
    "targetMonth",
    "target",
    "distributor",
    "depot",
    "product",
    "auditLog",
    "userRole",
    "rolePermission",
    "role",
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

const create = (input: Record<string, unknown>) =>
  inTenant(() => createTarget(nsm, targetCreateSchema.parse(input), meta));
const list = (who: SessionUser, q: Record<string, unknown>) =>
  inTenant(() => listTargets(who, targetListQuerySchema.parse({ year: YEAR, ...q })));

describe("targets", () => {
  it("splits the year into months that add up; one live target per slot", async () => {
    const t = await create({
      type: "PRIMARY",
      year: YEAR,
      territoryId: t1,
      productId,
      annualValue: "120000.05",
      annualQty: 1000,
    });
    expect(t.even).toBe(true);
    expect(t.months[0]).toEqual({ month: 1, value: "10000.01", qty: 84 });
    expect(t.months[11]).toEqual({ month: 12, value: "10000.00", qty: 83 });
    expect(
      await reasonOf(
        create({ type: "PRIMARY", year: YEAR, territoryId: t1, productId, annualValue: "1" }),
      ),
    ).toBe("duplicate");
    // All-products and SECONDARY are separate slots.
    await create({ type: "PRIMARY", year: YEAR, territoryId: t1, annualValue: "240000" });
    await create({ type: "SECONDARY", year: YEAR, territoryId: t1, annualValue: "50000" });
    // Units need a product.
    expect(
      targetCreateSchema.safeParse({
        type: "PRIMARY",
        year: YEAR,
        territoryId: t2,
        annualValue: "1",
        annualQty: 5,
      }).success,
    ).toBe(false);

    const updated = await inTenant(() =>
      updateTarget(
        nsm,
        t.id,
        targetUpdateSchema.parse({
          annualValue: "1200",
          annualQty: null,
          weights: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2],
        }),
        meta,
      ),
    );
    expect(updated.even).toBe(false);
    expect(updated.months.map((m) => m.value).slice(10)).toEqual(["400.00", "800.00"]);
    expect(updated.months[0]).toEqual({ month: 1, value: "0.00", qty: null });

    // Deleting frees the slot.
    const t2target = await create({
      type: "PRIMARY",
      year: YEAR,
      territoryId: t2,
      annualValue: "9",
    });
    await inTenant(() => deleteTarget(nsm, t2target.id, meta));
    await create({ type: "PRIMARY", year: YEAR, territoryId: t2, annualValue: "10" });
  });

  it("imports primary sales once and counts them as PRIMARY achievement", async () => {
    const cols = IMPORT_COLUMNS.SALES;
    const line = (v: Record<string, string>) => cols.map((c) => v[c] ?? "");
    const base = {
      invoice_date: `${YEAR}-12-01`,
      distributor_code: "D-001",
      territory_code: "T1",
      product_code: "NAPA500",
    };
    const csv = toCsv([
      [...cols],
      line({ ...base, invoice_no: "INV-1", qty: "100" }), // 120.00 from price
      line({ ...base, invoice_no: "INV-2", qty: "10", value: "30" }),
      line({ ...base, invoice_no: "INV-2", qty: "1" }), // duplicate in file
      line({ ...base, invoice_no: "INV-3", qty: "5", territory_code: "T9" }), // unknown
    ]);
    const run = async () => {
      const job = await inTenant(() =>
        createImport(
          nsm,
          { type: "SALES", fileName: "sales.csv", text: csv, bytes: csv.length },
          meta,
        ),
      );
      if (job.validRows) {
        await inTenant(() =>
          db.importJob.update({ where: { id: job.id }, data: { status: "QUEUED" } }),
        );
        await processImport({ importId: job.id, tenantId });
      }
      return inTenant(() => db.importJob.findFirstOrThrow({ where: { id: job.id } }));
    };
    const first = await run();
    expect(first).toMatchObject({ status: "DONE", totalRows: 4, validRows: 2, createdCount: 2 });
    // The same file again: every line is already there.
    const again = await run();
    expect(again).toMatchObject({ validRows: 0, createdCount: 0 });

    const sales = await inTenant(() =>
      listPrimarySales(nsm, { page: 1, pageSize: 20, month: `${YEAR}-12` }),
    );
    expect(sales).toMatchObject({ total: 2, totalValue: "150.00" });

    const dec = await list(nsm, { type: "PRIMARY", month: 12, territoryId: t1 });
    const byProduct = dec.items.find((i) => i.product)!;
    const all = dec.items.find((i) => !i.product)!;
    expect(byProduct.period).toMatchObject({
      value: "800.00",
      achievedValue: "150.00",
      achievedQty: 110,
      pct: 18.8,
    });
    expect(all.period).toMatchObject({ value: "20000.00", achievedValue: "150.00", qty: null });
    // November: nothing achieved.
    const nov = await list(nsm, { type: "PRIMARY", month: 11, territoryId: t1 });
    expect(nov.items.find((i) => i.product)!.period.achievedValue).toBe("0.00");
  });

  it("an MPO sees only their own territory's targets", async () => {
    const own = await list(mpo, { type: "PRIMARY" });
    expect(own.items.every((i) => i.territory.id === t1)).toBe(true);
    expect(own.total).toBe(2);
    const all = await list(nsm, { type: "PRIMARY" });
    expect(all.total).toBe(3);
  });
});
