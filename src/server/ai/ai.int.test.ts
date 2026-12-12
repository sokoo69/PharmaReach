/**
 * Potential scores and next best actions from real records: scope, cache and explanations, against
 * the real database (npm run test:int). Throwaway tenant, removed afterwards.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { runWithTenant } from "@/lib/tenant-context";
import type { AiProvider } from "./provider";
import { explainShown, getNextBest } from "./service";

const today = dhakaDate(new Date());
const HERE = { lat: 23.7383, lng: 90.3958 };
/** About 5.5 km north: not nearby. */
const AWAY = { lat: 23.7883, lng: 90.3958 };
const chamber = (at: typeof HERE) => [{ id: "c1", name: "Chamber", address: "", ...at, hours: [] }];
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

let tenantId = "";
const id: Record<string, string> = {};
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const home = (mpoId = id.mpo!) => inTenant(() => getNextBest(mpoId));

async function visit(doctorId: string, at: Date, answer?: "POSITIVE" | "NEGATIVE") {
  const dcr = await db.dcr.create({
    data: {
      clientUuid: randomUUID(),
      mpoId: id.mpo!,
      doctorId,
      checkInAt: at,
      checkInLat: HERE.lat,
      checkInLng: HERE.lng,
      checkInAccuracyM: 10,
      valid: true,
    },
  });
  if (answer)
    await db.dcrProduct.create({
      data: { dcrId: dcr.id, productId: id.product!, response: answer },
    });
}

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({ data: { name: "AI test", slug: `ai-${Date.now()}` } })
  ).id;
  await inTenant(async () => {
    const node = async (code: string) =>
      (await db.orgNode.create({ data: { type: "TERRITORY", code, name: code } })).id;
    id.t1 = await node("T1");
    id.t2 = await node("T2");
    for (const key of ["mpo", "stranger", "unassigned"])
      id[key] = (await unscopedDb.user.create({ data: { tenantId, name: key } })).id;
    const start = dayToDate(addDays(today, -100));
    await db.territoryAssignment.createMany({
      data: [
        { userId: id.mpo!, territoryId: id.t1!, startDate: start },
        { userId: id.stranger!, territoryId: id.t2!, startDate: start },
      ],
    });
    id.product = (
      await db.product.create({
        data: { code: "P1", name: "Alpha 20", price: "10.00", isFocus: true },
      })
    ).id;
    const doctor = async (
      name: string,
      doctorClass: "A" | "C",
      territoryId: string,
      at: typeof HERE,
    ) =>
      (
        await db.doctor.create({
          data: {
            name,
            doctorClass,
            territoryId,
            specialty: "Medicine",
            degree: "MBBS",
            chambers: chamber(at),
          },
        })
      ).id;
    id.strong = await doctor("Strong", "A", id.t1, HERE);
    id.weak = await doctor("Weak", "C", id.t1, AWAY);
    id.foreign = await doctor("Foreign", "A", id.t2, HERE);
    id.pharmacy = (
      await db.pharmacy.create({ data: { name: "Nearby", territoryId: id.t1, ...HERE } })
    ).id;
    id.depot = (await db.depot.create({ data: { code: "D1", name: "Depot" } })).id;
    const order = async (status: "DELIVERED" | "REJECTED", total: string) => {
      const o = await db.order.create({
        data: {
          orderNo: randomUUID().slice(0, 12),
          clientUuid: randomUUID(),
          pharmacyId: id.pharmacy!,
          mpoId: id.mpo!,
          depotId: id.depot!,
          territoryId: id.t1!,
          status,
          total,
          creditLimit: "0",
          dueAmount: "0",
          orderedAt: daysAgo(10),
        },
      });
      await db.orderItem.create({
        data: {
          orderId: o.id,
          productId: id.product!,
          qty: 10,
          unitPrice: "10.00",
          lineTotal: total,
        },
      });
    };
    await order("DELIVERED", "100.00");
    await order("REJECTED", "900.00");
    await visit(id.strong, daysAgo(40), "POSITIVE");
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { where: { tenantId } };
  await unscopedDb.nextBestAction.deleteMany(w);
  await unscopedDb.doctorPotential.deleteMany(w);
  await unscopedDb.dcr.deleteMany(w);
  await unscopedDb.order.deleteMany(w);
  await unscopedDb.depot.deleteMany(w);
  await unscopedDb.pharmacy.deleteMany(w);
  await unscopedDb.doctor.deleteMany(w);
  await unscopedDb.product.deleteMany(w);
  await unscopedDb.territoryAssignment.deleteMany(w);
  await unscopedDb.orgNode.deleteMany(w);
  await unscopedDb.user.deleteMany(w);
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("next best action", () => {
  it("suggests the MPO's own doctors, best first, with a product", async () => {
    const data = await home();
    expect(data.territory?.id).toBe(id.t1);
    expect(data.actions.map((a) => a.name)).toEqual(["Strong", "Weak"]);
    expect(data.actions[0]).toMatchObject({
      product: { id: id.product, name: "Alpha 20" },
      productWhy: ["FOCUS", "LIKED"],
      factors: {
        orders: { points: 30, ahead: 100 },
        response: { positive: 1 },
        access: { visits: 1, expected: 12 },
      },
      explanation: null,
    });
    // The only pharmacy is too far from the other doctor.
    expect(data.actions[1]!.factors.orders.ahead).toBeNull();
    expect(data.top.map((d) => d.name)).toEqual(["Strong", "Weak"]);
    expect(data.explaining).toBe(false);
  });

  it("keeps every MPO to their own territory", async () => {
    expect((await home(id.stranger)).top.map((d) => d.name)).toEqual(["Foreign"]);
    expect(await home(id.unassigned)).toMatchObject({ territory: null, actions: [], top: [] });
  });

  it("reads the cache until the MPO makes a visit", async () => {
    const row = () =>
      inTenant(() => db.nextBestAction.findUniqueOrThrow({ where: { mpoId: id.mpo! } }));
    const before = await row();
    await home();
    expect((await row()).computedAt).toEqual(before.computedAt);

    await inTenant(() => visit(id.strong!, new Date()));
    const data = await home();
    expect(data.actions.map((a) => a.name)).toEqual(["Weak"]);
    expect(data.top[0]!.factors.access.visits).toBe(2);
    expect((await row()).computedAt.getTime()).toBeGreaterThan(before.computedAt.getTime());
  });

  it("drops a doctor who was removed or moved, even from the cache", async () => {
    const move = (territoryId: string) =>
      inTenant(() => db.doctor.update({ where: { id: id.weak! }, data: { territoryId } }));
    await move(id.t2!);
    const data = await home();
    expect(data.actions).toEqual([]);
    expect(data.top.map((d) => d.name)).toEqual(["Strong"]);
    await move(id.t1!);
  });
});

describe("explanations", () => {
  const note = { en: "A short note about this doctor.", bn: "এই ডাক্তারকে নিয়ে ছোট একটি লেখা।" };
  const explain = (provider: AiProvider) => inTenant(() => explainShown(id.mpo!, provider));

  it("are asked for once, kept while they fit, and asked again when the facts change", async () => {
    // The second doctor's note is refused: it is not asked for again either.
    const provider = {
      explain: vi.fn<AiProvider["explain"]>(async (items) =>
        items.map((i) => (i.factors.class.value === "A" ? note : null)),
      ),
    };
    expect(await explain(provider)).toBe(1);
    const sent = JSON.stringify(provider.explain.mock.calls[0]);
    for (const secret of ["Strong", "Alpha", id.strong!, "100.00"])
      expect(sent).not.toContain(secret);
    expect((await home()).top.map((d) => d.explanation)).toEqual([note, null]);
    expect(await explain(provider)).toBe(0);
    expect(provider.explain).toHaveBeenCalledTimes(1);

    await inTenant(() => visit(id.strong!, new Date(), "NEGATIVE"));
    expect((await home()).top[0]!.explanation).toBeNull();
    await explain(provider);
    expect(provider.explain.mock.calls[1]![0]).toHaveLength(1);
  });

  it("leave the suggestions alone when the AI service fails", async () => {
    await inTenant(() => visit(id.strong!, new Date(), "NEGATIVE"));
    await expect(
      explain({ explain: () => Promise.reject(new Error("unreachable")) }),
    ).rejects.toThrow("unreachable");
    expect((await home()).top).toHaveLength(2);
  });
});
