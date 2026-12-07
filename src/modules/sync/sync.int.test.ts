/**
 * Offline sync against the real database: a visit recorded offline and synced twice exists once.
 * Needs DATABASE_URL; run with `npm run test:int`. Uses a throwaway tenant, removed afterwards.
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { storage } from "@/lib/storage";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createUser } from "@/modules/users/account-service";
import { processBatch } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };

let tenantId = "";
let mpo: SessionUser;
let doctorId = "";
let productId = "";
let photo: Uint8Array;
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

/** The ops a phone queues for one offline visit: check-in, report, photo, check-out. */
function offlineVisit() {
  const visit = randomUUID();
  const ops = [
    {
      opId: randomUUID(),
      type: "dcr.check_in",
      at: minutesAgo(90),
      payload: {
        clientUuid: visit,
        doctorId,
        lat: CHAMBER.lat + 0.0002,
        lng: CHAMBER.lng,
        accuracyM: 12,
      },
    },
    {
      opId: randomUUID(),
      type: "dcr.report",
      at: minutesAgo(80),
      payload: {
        visit,
        products: [{ productId, detailed: true, response: "POSITIVE" }],
        notes: "Offline visit",
      },
    },
    { opId: randomUUID(), type: "dcr.photo", at: minutesAgo(79), payload: { visit } },
    {
      opId: randomUUID(),
      type: "dcr.check_out",
      at: minutesAgo(75),
      payload: { visit, lat: CHAMBER.lat + 0.0003, lng: CHAMBER.lng, accuracyM: 10 },
    },
  ];
  return { visit, ops, files: new Map([[ops[2].opId, photo]]) };
}

beforeAll(async () => {
  photo = new Uint8Array(
    await sharp({ create: { width: 40, height: 30, channels: 3, background: "#0d9488" } })
      .jpeg()
      .toBuffer(),
  );
  const tenant = await unscopedDb.tenant.create({
    data: { name: "Sync test", slug: `sync-test-${Date.now()}` },
  });
  tenantId = tenant.id;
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
    const a = await node("AREA", "A", r.id);
    const t = await node("TERRITORY", "T", a.id);
    const user = (
      await createUser(
        admin,
        {
          name: "Offline MPO",
          email: null,
          phone: `+88017${String(Date.now()).slice(-8)}`,
          status: "ACTIVE",
          roleIds: [],
        },
        meta,
      )
    ).user;
    await assign(
      admin,
      user.id,
      { kind: "TERRITORY", nodeId: t.id, startDate: addDays(dhakaDate(new Date()), -3) },
      meta,
    );
    mpo = {
      id: user.id,
      tenantId,
      permissions: [...SYSTEM_ROLES.MPO.permissions],
    } as unknown as SessionUser;
    doctorId = (
      await createDoctor(
        admin,
        doctorInputSchema.parse({
          name: "Dr Offline",
          specialty: "Medicine",
          degree: "MBBS",
          doctorClass: "A",
          territoryId: t.id,
          chambers: [{ name: "Chamber", ...CHAMBER }],
        }),
        meta,
      )
    ).id;
    productId = (
      await createProduct(
        admin,
        productInputSchema.parse({ code: "SYNC1", name: "Sync drug", price: "1" }),
        meta,
      )
    ).id;
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  const photos = await unscopedDb.dcr.findMany({
    where: { ...w, photoUrl: { not: null } },
    select: { photoUrl: true },
  });
  for (const p of photos) await storage().delete(p.photoUrl!);
  for (const model of [
    "syncOp",
    "dcrProduct",
    "attendance",
    "dcr",
    "auditLog",
    "doctor",
    "product",
    "territoryAssignment",
    "user",
  ] as const) {
    await (
      unscopedDb[model] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }
    ).deleteMany({ where: w });
  }
  for (const type of ["TERRITORY", "AREA", "REGION", "ZONE"] as const) {
    await unscopedDb.orgNode.deleteMany({ where: { ...w, type } });
  }
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("POST /api/v1/sync (processBatch)", () => {
  it("creates a DCR recorded offline once, even when the batch is synced twice", async () => {
    const { visit, ops, files } = offlineVisit();

    const first = await inTenant(() => processBatch(mpo, ops, files, meta));
    expect(first.map((r) => r.status)).toEqual(["applied", "applied", "applied", "applied"]);

    // Response lost on the way back: the phone sends the very same batch again.
    const second = await inTenant(() => processBatch(mpo, ops, files, meta));
    expect(second.map((r) => r.status)).toEqual([
      "duplicate",
      "duplicate",
      "duplicate",
      "duplicate",
    ]);

    const rows = await inTenant(() => db.dcr.findMany({ where: { clientUuid: visit } }));
    expect(rows).toHaveLength(1);
    const [row] = rows;
    // The visit keeps the time it happened on the phone, and is marked as synced late.
    expect(Math.abs(row.checkInAt.getTime() - Date.parse(ops[0].at))).toBeLessThan(1000);
    expect(row.checkOutAt?.toISOString()).toBe(new Date(ops[3].at).toISOString());
    expect(row.flags).toMatchObject({ sync: { delayMin: expect.any(Number) } });
    expect(row.photoUrl).toBeTruthy();
    expect(row.notes).toBe("Offline visit");
    expect(await inTenant(() => db.dcrProduct.count({ where: { dcrId: row.id } }))).toBe(1);
    expect(
      await inTenant(() => db.syncOp.count({ where: { userId: mpo.id, status: "APPLIED" } })),
    ).toBe(4);
  });

  it("keeps one row when two syncs of the same check-in race", async () => {
    const { visit, ops } = offlineVisit();
    const checkIn = [ops[0]];
    const results = await inTenant(() =>
      Promise.all([
        processBatch(mpo, checkIn, new Map(), meta),
        processBatch(mpo, checkIn, new Map(), meta),
      ]),
    );
    const statuses = results
      .flat()
      .map((r) => r.status)
      .sort();
    expect(statuses[0]).toBe("applied");
    expect(["duplicate", "retry"]).toContain(statuses[1]); // the loser waits or sees it done
    expect(await inTenant(() => db.dcr.count({ where: { clientUuid: visit } }))).toBe(1);
    // Close it so later tests can check in again.
    await inTenant(() => processBatch(mpo, [ops[3]], new Map(), meta));
  });

  it("treats a re-queued check-in (new opId, same visit) as the same visit", async () => {
    const { visit, ops } = offlineVisit();
    await inTenant(() => processBatch(mpo, [ops[0]], new Map(), meta));
    const again = await inTenant(() =>
      processBatch(mpo, [{ ...ops[0], opId: randomUUID() }], new Map(), meta),
    );
    expect(again[0].status).toBe("applied");
    expect(await inTenant(() => db.dcr.count({ where: { clientUuid: visit } }))).toBe(1);
    await inTenant(() => processBatch(mpo, [ops[3]], new Map(), meta));
  });

  it("rejects a bad phone clock as a conflict, and replays that answer", async () => {
    const { ops } = offlineVisit();
    const future = { ...ops[0], at: new Date(Date.now() + 60 * 60_000).toISOString() };
    const [r1] = await inTenant(() => processBatch(mpo, [future], new Map(), meta));
    const [r2] = await inTenant(() => processBatch(mpo, [future], new Map(), meta));
    expect(r1).toMatchObject({ status: "conflict", code: "clock_ahead" });
    expect(r2).toMatchObject({ status: "conflict", code: "clock_ahead" });
  });

  it("reports later ops of a rejected visit as conflicts, not silent losses", async () => {
    const { ops } = offlineVisit();
    const outOfReach = { ...ops[0], payload: { ...ops[0].payload, doctorId: "no-such-doctor" } };
    const results = await inTenant(() => processBatch(mpo, [outOfReach, ops[1]], new Map(), meta));
    expect(results.map((r) => r.status)).toEqual(["conflict", "conflict"]);
    expect(results[1]).toMatchObject({ code: "visit_missing" });
  });
});
