"use client";

/**
 * Sync engine: sends queued writes to POST /api/v1/sync, oldest first, one user at a time.
 * - Order is kept: a write waiting on backoff holds back everything after it.
 * - Transient failures (offline, 5xx, 429, server "retry") back off exponentially with jitter.
 * - Rule failures come back as conflicts and leave the queue for the conflict screen.
 * - The server is idempotent per opId, so a resend after a lost response changes nothing.
 * One flush at a time per tab, and across tabs via the Web Locks API where available.
 */
import type { SyncOpResult } from "@/modules/sync/schema";
import {
  inFlight,
  listOutbox,
  notifyOutbox,
  onOutboxChange,
  removeRecord,
  updateRecord,
} from "./outbox";
import type { OutboxRecord } from "./outbox";
import { deviceReasonOf, handleDeviceRevoked } from "./revoked";

const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 15 * 60_000;
const MAX_JSON_OPS = 25;

/** Delay before the nth retry: 5 s, 10 s, 20 s … capped at 15 min, ±20% jitter. Pure. */
export function backoffMs(attempts: number, random: number = Math.random()): number {
  const raw = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));
  return Math.round(raw * (0.8 + 0.4 * random));
}

export type EngineState = {
  syncing: boolean;
  pending: number;
  conflicts: number;
  /** "offline" | "signed_out" | "server" when the last flush could not finish. */
  blockedBy: "offline" | "signed_out" | "server" | null;
  lastSyncedAt: number | null;
};

/** Also what the server renders: a page must not depend on what this phone has synced. */
export const NOT_STARTED: EngineState = {
  syncing: false,
  pending: 0,
  conflicts: 0,
  blockedBy: null,
  lastSyncedAt: null,
};
let state = NOT_STARTED;
const stateListeners = new Set<() => void>();
export const getEngineState = () => state;
export function onEngineState(fn: () => void): () => void {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}
function setState(patch: Partial<EngineState>) {
  state = { ...state, ...patch };
  stateListeners.forEach((fn) => fn());
}

/** Called after writes were applied (the shell refreshes server data). */
let onApplied: () => void = () => undefined;
export function setOnApplied(fn: () => void) {
  onApplied = fn;
}

async function refreshCounts(userId: string): Promise<OutboxRecord[]> {
  const all = await listOutbox(userId);
  setState({
    pending: all.filter((r) => r.status === "pending").length,
    conflicts: all.filter((r) => r.status === "conflict").length,
  });
  return all;
}

/** Next request: leading JSON writes (up to 25), or a single photo write with its file. */
function nextBatch(queue: OutboxRecord[]): OutboxRecord[] {
  if (queue[0].op.type === "dcr.photo") return [queue[0]];
  const batch: OutboxRecord[] = [];
  for (const r of queue) {
    if (r.op.type === "dcr.photo" || batch.length === MAX_JSON_OPS) break;
    batch.push(r);
  }
  return batch;
}

function request(batch: OutboxRecord[]): RequestInit {
  const ops = batch.map((r) => r.op);
  const photo = batch.find((r) => r.file);
  if (!photo?.file) {
    return {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ops }),
    };
  }
  const form = new FormData();
  form.set("ops", JSON.stringify(ops));
  form.set(`file:${photo.opId}`, photo.file, "photo.jpg");
  return { method: "POST", body: form };
}

async function delay(record: OutboxRecord, error: string): Promise<void> {
  const attempts = record.attempts + 1;
  await updateRecord(record.opId, {
    attempts,
    nextAttemptAt: Date.now() + backoffMs(attempts),
    lastError: error,
  });
}

let timer: ReturnType<typeof setTimeout> | null = null;
function scheduleAt(userId: string, at: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(userId), Math.max(1_000, at - Date.now()));
}

async function flushOnce(userId: string): Promise<void> {
  let applied = false;
  setState({ syncing: true, blockedBy: null });
  try {
    for (;;) {
      const queue = (await refreshCounts(userId)).filter((r) => r.status === "pending");
      if (!queue.length) {
        setState({ lastSyncedAt: Date.now() });
        return;
      }
      if (queue[0].nextAttemptAt > Date.now()) return scheduleAt(userId, queue[0].nextAttemptAt);
      if (typeof navigator !== "undefined" && !navigator.onLine)
        return setState({ blockedBy: "offline" });

      const batch = nextBatch(queue);
      batch.forEach((r) => inFlight.add(r.opId));
      let res: Response;
      try {
        res = await fetch("/api/v1/sync", { ...request(batch), credentials: "same-origin" });
      } catch {
        await delay(batch[0], "network");
        setState({ blockedBy: "offline" });
        continue; // the loop now waits on the backoff
      } finally {
        batch.forEach((r) => inFlight.delete(r.opId));
      }
      if (res.status === 401) {
        const reason = deviceReasonOf(await res.json().catch(() => null));
        if (reason) void handleDeviceRevoked(reason);
        return setState({ blockedBy: "signed_out" });
      }
      if (!res.ok) {
        await delay(batch[0], `http_${res.status}`);
        setState({ blockedBy: "server" });
        continue;
      }
      const { data } = (await res.json()) as { data: { results: SyncOpResult[] } };
      const byId = new Map(data.results.map((r) => [r.opId, r]));
      for (const record of batch) {
        const r = byId.get(record.opId);
        if (!r || r.status === "retry") {
          // The first unfinished write takes the backoff; the rest stay queued behind it.
          if (!r || r.code !== "waiting") await delay(record, r?.code ?? "no_result");
          break;
        }
        if (r.status === "conflict") {
          await updateRecord(record.opId, {
            status: "conflict",
            conflict: { code: r.code, message: r.message },
          });
        } else {
          await removeRecord(record.opId);
          applied = true;
        }
      }
    }
  } finally {
    setState({ syncing: false });
    await refreshCounts(userId);
    notifyOutbox();
    if (applied) onApplied();
  }
}

let running: Promise<void> | null = null;

/** Sends this user's queue now (no-op if a flush is already running). */
export function flush(userId: string): Promise<void> {
  if (running) return running;
  const run = async (): Promise<void> => flushOnce(userId);
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  const p: Promise<void> = locks
    ? locks.request("pharmareach-sync", run).then(() => undefined)
    : run();
  running = p.finally(() => {
    running = null;
  });
  return running;
}

/** Keeps the counts in step with the queue (e.g. after enqueue or discard). */
export function watchCounts(userId: string): () => void {
  void refreshCounts(userId);
  return onOutboxChange(() => void refreshCounts(userId));
}
