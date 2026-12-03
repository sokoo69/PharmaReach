import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncOpResult } from "@/modules/sync/schema";
import { getOfflineDb } from "./db";
import { backoffMs, flush, getEngineState } from "./engine";
import { enqueue, listOutbox, retryRecord, updateRecord } from "./outbox";

const USER = "mpo-1";
const label = { kind: "DOCTOR" as const, targetId: "d1", name: "Dr A" };
const checkIn = (visit = crypto.randomUUID()) => ({
  userId: USER,
  visit,
  label,
  op: {
    opId: crypto.randomUUID(),
    type: "dcr.check_in" as const,
    at: new Date().toISOString(),
    payload: { clientUuid: visit, doctorId: "d1", lat: 23.7, lng: 90.4, accuracyM: 10 },
  },
});
const report = (visit: string, notes: string) => ({
  userId: USER,
  visit,
  label,
  op: {
    opId: crypto.randomUUID(),
    type: "dcr.report" as const,
    at: new Date().toISOString(),
    payload: { visit, products: [], notes },
  },
});

type Sent = { ops: { opId: string }[]; multipart: boolean };
let sent: Sent[] = [];
/** A fake /api/v1/sync: `decide` picks each op's result; status overrides the whole reply. */
function server(
  decide: (opId: string, i: number) => SyncOpResult["status"] | { conflict: string } = () =>
    "applied",
  status = 200,
) {
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const multipart = init.body instanceof FormData;
    const ops = multipart
      ? JSON.parse((init.body as FormData).get("ops") as string)
      : JSON.parse(init.body as string).ops;
    sent.push({ ops, multipart });
    if (status !== 200) return new Response("{}", { status });
    const results = ops.map((op: { opId: string }, i: number) => {
      const d = decide(op.opId, i);
      return typeof d === "object"
        ? { opId: op.opId, status: "conflict", code: d.conflict, message: "x" }
        : { opId: op.opId, status: d, code: "server_error" };
    });
    return new Response(JSON.stringify({ data: { results } }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(async () => {
  sent = [];
  vi.stubGlobal("navigator", { onLine: true });
  await (await getOfflineDb()).clear("outbox");
});

describe("backoffMs", () => {
  it("doubles from 5 s, caps at 15 min, with ±20% jitter", () => {
    expect([1, 2, 3, 4].map((n) => backoffMs(n, 0.5))).toEqual([5_000, 10_000, 20_000, 40_000]);
    expect(backoffMs(30, 0.5)).toBe(15 * 60_000);
    expect(backoffMs(1, 0)).toBe(4_000);
    expect(backoffMs(1, 1)).toBe(6_000);
  });
});

describe("sync engine", () => {
  it("keeps writes queued while offline and sends nothing", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const fetch = server();
    await enqueue(checkIn());
    await flush(USER);
    expect(fetch).not.toHaveBeenCalled();
    expect(getEngineState()).toMatchObject({ pending: 1, blockedBy: "offline" });
  });

  it("sends once when online; a second sync has nothing to send", async () => {
    const fetch = server();
    await enqueue(checkIn());
    await flush(USER);
    await flush(USER);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await listOutbox(USER)).toEqual([]);
  });

  it("resends the same opId after a lost response, and the server's 'duplicate' clears it", async () => {
    const rec = await enqueue(checkIn());
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network down");
      }),
    );
    await flush(USER);
    const [waiting] = await listOutbox(USER);
    expect(waiting).toMatchObject({ opId: rec.opId, attempts: 1, lastError: "network" });
    expect(waiting.nextAttemptAt).toBeGreaterThan(Date.now());

    await updateRecord(rec.opId, { nextAttemptAt: 0 }); // the backoff has passed
    server(() => "duplicate");
    await flush(USER);
    expect(sent[0].ops.map((o) => o.opId)).toEqual([rec.opId]);
    expect(await listOutbox(USER)).toEqual([]);
  });

  it("backs off on a server error and keeps later writes behind the first", async () => {
    const a = await enqueue(checkIn());
    await enqueue(checkIn());
    server(undefined, 503);
    await flush(USER);
    expect(sent).toHaveLength(1);
    const [first, second] = await listOutbox(USER);
    expect(first).toMatchObject({ opId: a.opId, attempts: 1, lastError: "http_503" });
    expect(second.attempts).toBe(0);
    await flush(USER); // still inside the backoff: nothing is sent
    expect(sent).toHaveLength(1);
  });

  it("moves refused writes to the conflict list and lets the user retry them", async () => {
    const rec = await enqueue(checkIn());
    server(() => ({ conflict: "open_visit" }));
    await flush(USER);
    expect(await listOutbox(USER)).toMatchObject([
      { status: "conflict", conflict: { code: "open_visit" } },
    ]);
    expect(getEngineState()).toMatchObject({ pending: 0, conflicts: 1 });
    await retryRecord(rec.opId);
    server();
    await flush(USER);
    expect(await listOutbox(USER)).toEqual([]);
  });

  it("sends a photo alone as multipart, JSON writes together, in order", async () => {
    const visit = crypto.randomUUID();
    await enqueue(checkIn(visit));
    await enqueue({
      ...report(visit, "x"),
      op: {
        opId: crypto.randomUUID(),
        type: "dcr.photo",
        at: new Date().toISOString(),
        payload: { visit },
      },
      file: new Blob(["jpg"]),
    });
    await enqueue(report(visit, "after photo"));
    server();
    await flush(USER);
    expect(sent.map((s) => [s.ops.length, s.multipart])).toEqual([
      [1, false],
      [1, true],
      [1, false],
    ]);
  });

  it("keeps only the latest unsent report of a visit", async () => {
    const visit = crypto.randomUUID();
    await enqueue(report(visit, "first draft"));
    const latest = await enqueue(report(visit, "final"));
    expect((await listOutbox(USER)).map((r) => r.opId)).toEqual([latest.opId]);
  });

  it("never sends another user's queued writes", async () => {
    await enqueue({ ...checkIn(), userId: "someone-else" });
    const fetch = server();
    await flush(USER);
    expect(fetch).not.toHaveBeenCalled();
    expect(await listOutbox("someone-else")).toHaveLength(1);
  });
});
