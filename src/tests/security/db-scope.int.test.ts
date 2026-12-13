/** The tenant-scoped client (src/lib/db.ts) on every model: no operation reaches another company. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, unscopedDb } from "@/lib/db";
import { runWithTenant } from "@/lib/tenant-context";
import { modelDelegate, TENANT_MODELS } from "@/server/demo";
import { createCompany, dump, removeCompany, type Company } from "./company";

type Where = { where?: object; data?: object; _count?: boolean; by?: string[] };
type Model = Record<
  | "findMany"
  | "findFirst"
  | "findUnique"
  | "count"
  | "aggregate"
  | "groupBy"
  | "update"
  | "updateMany"
  | "updateManyAndReturn"
  | "delete"
  | "deleteMany",
  (args: Where) => Promise<unknown>
>;

let victim: Company;
let before: Record<string, string[]>;
let outsider = "";
const scoped = (name: string) => modelDelegate(db, name as never) as unknown as Model;
const asOutsider = <T>(fn: () => Promise<T>) => runWithTenant(outsider, fn);

beforeAll(async () => {
  victim = await createCompany("scope");
  before = await dump(victim.tenantId);
  const tenant = await unscopedDb.tenant.create({
    data: { name: "Outsider", slug: `sec-outsider-${Date.now()}` },
  });
  outsider = tenant.id;
}, 120_000);

afterAll(async () => {
  if (victim) await removeCompany(victim.tenantId);
  if (outsider) await removeCompany(outsider);
  await unscopedDb.$disconnect();
}, 60_000);

describe("tenant-scoped client", () => {
  it.each(TENANT_MODELS)("%s", async (name) => {
    const rows = before[name];
    // The company has rows in every table, so an empty answer means "hidden", not "no data".
    expect(rows.length).toBeGreaterThan(0);
    const { id } = JSON.parse(rows[0]) as { id: string };
    const theirs = { tenantId: victim.tenantId };
    const m = scoped(name);

    await asOutsider(async () => {
      expect(await m.findMany({})).toEqual([]);
      expect(await m.findMany({ where: theirs })).toEqual([]);
      expect(await m.findMany({ where: { OR: [theirs, { id }] } })).toEqual([]);
      expect(await m.findFirst({ where: { id } })).toBeNull();
      expect(await m.findUnique({ where: { id } })).toBeNull();
      expect(await m.count({ where: theirs })).toBe(0);
      expect(await m.aggregate({ where: theirs, _count: true })).toEqual({ _count: 0 });
      expect(await m.groupBy({ by: ["id"], where: theirs })).toEqual([]);
      expect(await m.updateMany({ where: { id }, data: { id: randomUUID() } })).toEqual({
        count: 0,
      });
      expect(await m.updateManyAndReturn({ where: theirs, data: { id: randomUUID() } })).toEqual(
        [],
      );
      expect(await m.deleteMany({ where: theirs })).toEqual({ count: 0 });
      await expect(m.update({ where: { id }, data: { id: randomUUID() } })).rejects.toThrow();
      await expect(m.delete({ where: { id } })).rejects.toThrow();
    });
  });

  it("leaves the other company's rows exactly as they were", async () => {
    expect(await dump(victim.tenantId)).toEqual(before);
  });

  it("stamps its own tenant on new rows and never moves a row", async () => {
    await asOutsider(async () => {
      const data = { tenantId: victim.tenantId, type: "ZONE", code: "Z-X", name: "Zone" } as const;
      const one = await db.orgNode.create({ data });
      expect(one.tenantId).toBe(outsider);
      const many = await db.orgNode.createManyAndReturn({ data: [{ ...data, code: "Z-Y" }] });
      expect(many.map((r) => r.tenantId)).toEqual([outsider]);
      const key = { tenantId: victim.tenantId, code: "Z-X" };
      const moved = await db.orgNode.update({ where: { id: one.id }, data: { ...key } });
      expect(moved.tenantId).toBe(outsider);
      await db.orgNode.updateMany({ where: {}, data: { tenantId: victim.tenantId } });
      expect(await db.orgNode.count()).toBe(2);
    });
  });

  it("refuses to run without a company", async () => {
    await expect((async () => db.doctor.count())()).rejects.toThrow();
  });
});
