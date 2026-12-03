import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfflineBundle } from "@/modules/mpo/schema";
import { getOfflineDb } from "./db";
import { clearOfflineData, readSyncMeta, syncOffline } from "./sync";

const bundle = (userId: string, doctors: string[]): OfflineBundle => ({
  userId,
  tenantId: "t1",
  generatedAt: new Date().toISOString(),
  doctors: doctors.map((name, i) => ({
    id: `${userId}-d${i}`,
    name,
    specialty: "Medicine",
    degree: "MBBS",
    doctorClass: "A",
    territoryCode: "T1",
    chambers: [],
  })),
  products: [{ id: "p1", code: "NAP", name: "Napa", price: "1.20", isFocus: true }],
  pharmacies: [
    {
      id: `${userId}-ph1`,
      name: "Lazz Pharma",
      address: "Dhanmondi",
      territoryCode: "T1",
      status: "ACTIVE",
      creditLimit: "50000.00",
      dueAmount: "1200.00",
    },
  ],
  today: { date: "2026-11-25", planStatus: "APPROVED", items: [] },
  rules: { radiusM: 100, maxAccuracyM: 50, photoRequired: false, sampleLimit: 10 },
  sampleStock: [],
});

const serve = (body: OfflineBundle | null, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify({ data: body, error: null }), { status }));

const doctorNames = async () =>
  (await (await getOfflineDb()).getAll("doctors")).map((d) => d.name).sort();

beforeEach(async () => {
  vi.stubGlobal("navigator", { onLine: true });
  await clearOfflineData();
});

describe("syncOffline", () => {
  it("saves the bundle and records counts", async () => {
    vi.stubGlobal("fetch", serve(bundle("u1", ["Dr A", "Dr B"])));
    const r = await syncOffline({ force: true });
    expect(r).toMatchObject({
      status: "synced",
      meta: { userId: "u1", counts: { doctors: 2, products: 1, todayItems: 0 } },
    });
    expect(await doctorNames()).toEqual(["Dr A", "Dr B"]);
  });

  it("replaces everything when another user syncs on the same device", async () => {
    vi.stubGlobal("fetch", serve(bundle("u1", ["Dr A", "Dr B"])));
    await syncOffline({ force: true });
    vi.stubGlobal("fetch", serve(bundle("u2", ["Dr Z"])));
    await syncOffline({ force: true });
    expect(await doctorNames()).toEqual(["Dr Z"]);
    expect((await readSyncMeta())?.userId).toBe("u2");
  });

  it("skips automatic syncs within 15 minutes, but not forced ones", async () => {
    const fetch = serve(bundle("u1", ["Dr A"]));
    vi.stubGlobal("fetch", fetch);
    await syncOffline({ force: true });
    expect((await syncOffline()).status).toBe("fresh");
    await syncOffline({ force: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does nothing offline and keeps the saved data", async () => {
    vi.stubGlobal("fetch", serve(bundle("u1", ["Dr A"])));
    await syncOffline({ force: true });
    vi.stubGlobal("navigator", { onLine: false });
    expect((await syncOffline({ force: true })).status).toBe("offline");
    expect(await doctorNames()).toEqual(["Dr A"]);
  });

  it("wipes saved data when the session has ended (401)", async () => {
    vi.stubGlobal("fetch", serve(bundle("u1", ["Dr A"])));
    await syncOffline({ force: true });
    vi.stubGlobal("fetch", serve(null, 401));
    expect((await syncOffline({ force: true })).status).toBe("signed_out");
    expect(await doctorNames()).toEqual([]);
    expect(await readSyncMeta()).toBeNull();
  });

  it("reports a server error without touching saved data", async () => {
    vi.stubGlobal("fetch", serve(bundle("u1", ["Dr A"])));
    await syncOffline({ force: true });
    vi.stubGlobal("fetch", serve(null, 500));
    expect((await syncOffline({ force: true })).status).toBe("failed");
    expect(await doctorNames()).toEqual(["Dr A"]);
  });
});

describe("clearOfflineData", () => {
  it("empties every store (run on sign-out)", async () => {
    vi.stubGlobal("fetch", serve(bundle("u1", ["Dr A"])));
    await syncOffline({ force: true });
    await clearOfflineData();
    const db = await getOfflineDb();
    expect([
      await db.count("doctors"),
      await db.count("products"),
      await db.count("plans"),
    ]).toEqual([0, 0, 0]);
    expect(await readSyncMeta()).toBeNull();
  });
});

describe("queued writes survive a lost session", () => {
  const queued = () => ({
    userId: "u1",
    visit: "v1",
    label: { kind: "DOCTOR" as const, targetId: "d1", name: "Dr A" },
    op: {
      opId: crypto.randomUUID(),
      type: "dcr.check_in" as const,
      at: new Date().toISOString(),
      payload: {
        clientUuid: crypto.randomUUID(),
        doctorId: "d1",
        lat: 23.7,
        lng: 90.4,
        accuracyM: 10,
      },
    },
  });

  it("keeps unsynced visits when the server says the session ended (401)", async () => {
    const { enqueue, countQueued } = await import("./outbox");
    await enqueue(queued());
    vi.stubGlobal("fetch", serve(null, 401));
    await syncOffline({ force: true });
    expect(await countQueued()).toBe(1);
  });

  it("drops them only when sign-out asks for it", async () => {
    const { enqueue, countQueued } = await import("./outbox");
    await enqueue(queued());
    await clearOfflineData();
    expect(await countQueued()).toBeGreaterThan(0);
    await clearOfflineData({ outbox: true });
    expect(await countQueued()).toBe(0);
  });
});
