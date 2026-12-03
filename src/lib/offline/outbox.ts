"use client";

/**
 * The write queue (docs/ARCHITECTURE.md "Offline"): every MPO write is stored here first, then
 * sent by the sync engine (./engine.ts), online or not. Records carry their userId so a shared
 * phone never sends one person's writes under another's session.
 */
import type { SyncOpInput } from "@/modules/sync/schema";
import { getOfflineDb, offlineSupported } from "./db";
import type { OutboxLabel, OutboxRecord } from "./outbox-types";

export type { OutboxLabel, OutboxRecord } from "./outbox-types";

const listeners = new Set<() => void>();
export function onOutboxChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const notifyOutbox = () => listeners.forEach((fn) => fn());

/** Writes being sent right now: never coalesced away mid-flight. */
export const inFlight = new Set<string>();

/** This user's queued writes, oldest first. */
export async function listOutbox(userId: string): Promise<OutboxRecord[]> {
  if (!offlineSupported()) return [];
  const all = await (await getOfflineDb()).getAllFromIndex("outbox", "byCreatedAt");
  return all.filter((r) => r.userId === userId);
}

/**
 * Queues a write. A newer report or photo for the same visit replaces an older one still waiting
 * (drafts are last-write-wins anyway, so only the latest needs sending).
 */
export async function enqueue(input: {
  userId: string;
  op: SyncOpInput;
  visit: string;
  label: OutboxLabel;
  file?: Blob;
}): Promise<OutboxRecord> {
  const db = await getOfflineDb();
  const record: OutboxRecord = {
    ...input,
    opId: input.op.opId,
    createdAt: Date.now(),
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
  };
  const tx = db.transaction("outbox", "readwrite");
  if (input.op.type === "dcr.report" || input.op.type === "dcr.photo") {
    for (const old of await tx.store.getAll()) {
      const replaceable =
        old.userId === input.userId &&
        old.visit === input.visit &&
        old.op.type === input.op.type &&
        old.status === "pending" &&
        !inFlight.has(old.opId);
      if (replaceable) await tx.store.delete(old.opId);
    }
  }
  // Strictly increasing send order, even for writes queued in the same millisecond.
  const last = await tx.store.index("byCreatedAt").openCursor(null, "prev");
  record.createdAt = Math.max(record.createdAt, (last?.value.createdAt ?? 0) + 1);
  await tx.store.put(record);
  await tx.done;
  notifyOutbox();
  return record;
}

export async function updateRecord(opId: string, patch: Partial<OutboxRecord>): Promise<void> {
  const db = await getOfflineDb();
  const current = await db.get("outbox", opId);
  if (!current) return;
  await db.put("outbox", { ...current, ...patch });
}

export async function removeRecord(opId: string): Promise<void> {
  await (await getOfflineDb()).delete("outbox", opId);
}

/** Conflict screen: drop a write the server refused (or one the user no longer wants). */
export async function discard(opId: string): Promise<void> {
  await removeRecord(opId);
  notifyOutbox();
}

/**
 * Conflict screen: try a refused write again (e.g. after the admin fixed the cause). The server
 * remembers a refusal per opId, so a write whose payload is idempotent by itself (an order, keyed
 * by its clientUuid) is resent under a fresh opId; other writes keep theirs.
 */
export async function retryRecord(opId: string): Promise<void> {
  const reset = {
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    conflict: undefined,
    lastError: undefined,
  } as const;
  const db = await getOfflineDb();
  const current = await db.get("outbox", opId);
  if (current?.op.type === "order.create") {
    const fresh = crypto.randomUUID();
    const tx = db.transaction("outbox", "readwrite");
    await tx.store.delete(opId);
    await tx.store.put({ ...current, ...reset, opId: fresh, op: { ...current.op, opId: fresh } });
    await tx.done;
  } else {
    await updateRecord(opId, reset);
  }
  notifyOutbox();
}

/** Every queued write on this phone, any user (sign-out warns before they are dropped). */
export async function countQueued(): Promise<number> {
  return offlineSupported() ? (await getOfflineDb()).count("outbox") : 0;
}

export const newOpId = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();
