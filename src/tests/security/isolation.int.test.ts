/**
 * Two filled companies, `own` and `victim`. Through the real route handlers, the strongest user of
 * `own` (every permission) must not read, change or point at anything of `victim`.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { unscopedDb } from "@/lib/db";
import type { Attack } from "./attack";
import { ATTACKS, NO_FOREIGN_ID } from "./attacks";
import { call, current, type Reply } from "./client";
import { ITEMS, reads, type Read } from "./reads";
import { createCompany, dump, idsIn, removeCompany, type Company } from "./company";
import { loadRoutes, type Route } from "./routes";

vi.mock("@/lib/auth", () => ({ auth: () => Promise.resolve(current.session) }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve(new Map()),
}));
vi.mock("next-intl/server", () => ({
  getLocale: () => Promise.resolve("en"),
  getTranslations: () => Promise.resolve((key: string) => key),
}));
// The limiter has its own test; this file sends far more than a person would.
vi.mock("@/lib/rate-limit", () => ({
  consume: () => Promise.resolve({ allowed: true, remaining: 1, retryAfterSec: 1 }),
  reset: () => Promise.resolve(),
}));

let own: Company, victim: Company;
let routes: Route[] = [];
const made: string[] = [];
const route = (name: string): Route => {
  const r = routes.find((x) => x.name === name);
  if (!r) throw new Error(`No such route: ${name}`);
  return r;
};

const readAs = (c: Company, r: Read) =>
  call(route(r.name), { user: c.as(r.as ?? "SUPER_ADMIN"), params: r.params, query: r.query });

beforeAll(async () => {
  routes = await loadRoutes();
  own = await createCompany("own");
  made.push(own.tenantId);
}, 180_000);

afterAll(async () => {
  for (const id of made) await removeCompany(id);
  await unscopedDb.$disconnect();
}, 120_000);

describe("reading", () => {
  it("shows the same before and after another company fills the same tables", async () => {
    const list = reads(own, routes);
    // Warm up: some screens work things out and store them on first use.
    for (const r of list) await readAs(own, r);
    const before: Reply[] = [];
    for (const r of list) before.push(await readAs(own, r));
    const closed = list.flatMap((r, i) =>
      before[i].status === 200
        ? []
        : [`${r.name} ${r.params?.key ?? ""} ${before[i].status} ${before[i].text.slice(0, 300)}`],
    );
    expect(closed).toEqual([]);

    victim = await createCompany("victim");
    made.push(victim.tenantId);
    const foreign = new Set(
      Object.values(await dump(victim.tenantId))
        .flat()
        .flatMap(idsIn),
    );
    expect(foreign.size).toBeGreaterThan(5_000);
    const mine = new Set(
      Object.values(await dump(own.tenantId))
        .flat()
        .flatMap(idsIn),
    );

    for (const [i, r] of list.entries()) {
      const after = await readAs(own, r);
      const label = `${r.name} ${r.params?.key ?? ""}`;
      expect([label, idsIn(after.text).filter((x) => foreign.has(x) && !mine.has(x))]).toEqual([
        label,
        [],
      ]);
      // Counts and sums carry no ids: they must not move either.
      if (!/audit|notifications|exports\/jobs/.test(r.name))
        expect([label, stable(after.text)]).toEqual([label, stable(before[i].text)]);
    }
  }, 300_000);

  it("finds no single record of another company, and the caller's own ones", async () => {
    const singles = routes.filter(
      (r) =>
        r.method === "GET" && /\[/.test(r.path) && !/^super|\[key\]|my\/\[month\]/.test(r.path),
    );
    expect(singles.filter((r) => !ITEMS[r.path]).map((r) => r.name)).toEqual([]);
    for (const r of singles) {
      const params = (c: Company) => {
        const value = String(c.ids[ITEMS[r.path]]);
        return { id: value, pharmacyId: value, userId: value, month: c.ids.month };
      };
      const user = own.as("SUPER_ADMIN");
      const theirs = await call(r, { user, params: params(victim) });
      expect([r.name, theirs.status]).toEqual([r.name, 404]);
      const mine = await call(r, { user, params: params(own) });
      // No photo and no finished file exist here; everything else opens.
      if (!/photo|download/.test(r.path)) expect([r.name, mine.status]).toEqual([r.name, 200]);
    }
  });

  it("ignores another company's ids used as filters", async () => {
    const v = victim.ids;
    const filters = {
      node: v.area,
      userId: v.mpo,
      mpoId: v.mpo,
      territoryId: v.territory,
      pharmacyId: v.pharmacy,
      productId: v.product,
      depotId: v.depot,
      distributorId: v.distributor,
      actorId: v.mpo,
      dcrId: v.visit,
    };
    const foreign = new Set(
      Object.values(await dump(victim.tenantId))
        .flat()
        .flatMap(idsIn),
    );
    const asked = new Set<string>(Object.values(filters));
    for (const r of reads(own, routes)) {
      const reply = await readAs(own, { ...r, query: { ...r.query, ...filters } });
      const leaked = idsIn(reply.text).filter((x) => foreign.has(x) && !asked.has(x));
      expect([r.name, r.params?.key, leaked]).toEqual([r.name, r.params?.key, []]);
      expect([r.name, reply.status < 500]).toEqual([r.name, true]);
    }
  }, 120_000);

  it("does not open a live stream for another company's area", async () => {
    const reply = await call(route("GET dashboard/live/stream"), {
      user: own.as("SUPER_ADMIN"),
      query: { node: victim.ids.area },
    });
    expect([400, 403, 404]).toContain(reply.status);
  });
});

const attack = (a: Attack, v: Company): Promise<Reply> =>
  call(route(a.route), {
    user: own.as(a.as ?? "SUPER_ADMIN"),
    params: a.params?.(v.ids, own.ids),
    body: a.body?.(v.ids, own.ids),
  });
const label = (a: Attack) => `${a.route} (${a.what})`;
const answer = (r: Reply) => ({ status: r.status, message: r.message, reason: r.reason });

describe("writing", () => {
  it("has an attack for every write that names a record", () => {
    const covered = new Set([...ATTACKS.map((a) => a.route), ...NO_FOREIGN_ID]);
    const writes = routes.filter((r) => r.method !== "GET" && !r.path.startsWith("super/"));
    expect(writes.filter((r) => !covered.has(r.name)).map((r) => r.name)).toEqual([]);
  });

  it("refuses every one of them, and leaves the other company untouched", async () => {
    // An open visit would refuse a check-in before its ids are looked at.
    await unscopedDb.dcr.updateMany({
      where: { tenantId: own.tenantId, checkOutAt: null },
      data: { checkOutAt: new Date() },
    });
    const before = await dump(victim.tenantId);
    const refused = new Map<string, Reply>();
    for (const a of ATTACKS) {
      const reply = await attack(a, victim);
      refused.set(label(a), reply);
      // A schema error would mean the request never reached the check.
      expect([label(a), reply.badInput]).toEqual([label(a), false]);
      expect([label(a), reply.message, [400, 403, 404, 409].includes(reply.status)]).toEqual([
        label(a),
        reply.message,
        true,
      ]);
    }
    await specialWrites();

    const after = await dump(victim.tenantId);
    for (const model of Object.keys(before))
      expect([model, after[model]]).toEqual([model, before[model]]);

    // No row of `own` points at a record of `victim`.
    const foreign = new Set(Object.values(after).flat().flatMap(idsIn));
    const shared = new Set((await unscopedDb.plan.findMany()).map((p) => p.id));
    for (const [model, rows] of Object.entries(await dump(own.tenantId))) {
      // The log of a download keeps the filters as they were asked for (it held no rows).
      const checked = rows.filter((r) => !r.includes('"action":"export.download"'));
      const pointing = checked.flatMap(idsIn).filter((x) => foreign.has(x) && !shared.has(x));
      expect([model, pointing]).toEqual([model, []]);
    }

    // Control: the same request with the caller's own record gets a different answer.
    for (const a of [...ATTACKS.filter((x) => !x.last), ...ATTACKS.filter((x) => x.last)]) {
      const mine = await attack(a, own);
      expect([label(a), answer(mine)]).not.toEqual([label(a), answer(refused.get(label(a))!)]);
    }
  }, 300_000);
});

/** Writes that answer 200 and report (or ignore) the bad id inside. */
async function specialWrites(): Promise<void> {
  const mpo = own.as("MPO");
  const op = (type: string, payload: unknown) => ({
    opId: randomUUID(),
    at: new Date().toISOString(),
    type,
    payload,
  });
  const fix = { lat: own.ids.chamber.lat, lng: own.ids.chamber.lng, accuracyM: 10 };
  const synced = await call(route("POST sync"), {
    user: mpo,
    body: {
      ops: [
        op("dcr.check_in", { ...fix, clientUuid: randomUUID(), doctorId: victim.ids.doctor }),
        op("order.create", {
          clientUuid: randomUUID(),
          pharmacyId: victim.ids.pharmacy,
          items: [{ productId: own.ids.product, qty: 1 }],
        }),
      ],
    },
  });
  const { data } = JSON.parse(synced.text) as { data: { results: { status: string }[] } };
  expect(data.results.map((r) => r.status)).toEqual(["conflict", "conflict"]);

  const read = await call(route("POST notifications/read"), {
    user: own.as("SUPER_ADMIN"),
    body: { ids: [victim.ids.notification] },
  });
  expect(read.status).toBe(200);

  const counted = await call(route("POST samples/counts/mine"), {
    user: mpo,
    body: { lines: [{ batchId: victim.ids.batch, counted: 1 }] },
  });
  expect(counted.status).toBeGreaterThanOrEqual(400);

  const photo = new FormData();
  photo.set("photo", new File([new Uint8Array([0xff, 0xd8, 0xff])], "p.jpg"));
  const shot = await call(route("POST dcr/[id]/photo"), {
    user: mpo,
    params: { id: victim.ids.visit },
    body: photo,
  });
  expect(shot.status).toBe(404);
}

/** Times of the answer itself change between two calls. */
const stable = (text: string): string =>
  text.replace(/"\d{4}-\d\d-\d\dT[\d:.]+Z"/g, '"time"').replace(/Generated[^\n]*/g, "");
