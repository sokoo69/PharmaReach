import type { SyncOpInput } from "@/modules/sync/schema";

/** What the UI shows for a queued write before the server has it. */
export type OutboxLabel = {
  kind: "DOCTOR" | "PHARMACY";
  targetId: string;
  name: string;
  place?: string;
  /** Check-in only: the phone's own verdict, shown until the server's arrives. */
  estimate?: { valid: boolean; distanceM: number | null };
};

/**
 * One queued write. `op` is exactly what POST /api/v1/sync receives; the rest is local bookkeeping.
 * pending: waiting to be sent (nextAttemptAt says when). conflict: the server refused it for good;
 * it stays until the user retries or discards it on the sync screen.
 */
export type OutboxRecord = {
  opId: string;
  userId: string;
  op: SyncOpInput;
  /** The visit (check-in clientUuid) the write belongs to. */
  visit: string;
  label: OutboxLabel;
  /** Photo bytes for dcr.photo. */
  file?: Blob;
  /** Local enqueue time (ms): the send order. */
  createdAt: number;
  status: "pending" | "conflict";
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  conflict?: { code: string; message: string };
};
