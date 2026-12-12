"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getEngineState, NOT_STARTED, onEngineState, type EngineState } from "./engine";
import { listOutbox, onOutboxChange, type OutboxRecord } from "./outbox";

/** The sync engine's live state (counts, syncing, why it is blocked). */
export function useEngineState(): EngineState {
  return useSyncExternalStore(onEngineState, getEngineState, () => NOT_STARTED);
}

/** This user's queued writes, oldest first, re-read on every queue change. */
export function useOutbox(userId: string): OutboxRecord[] {
  const [records, setRecords] = useState<OutboxRecord[]>([]);
  useEffect(() => {
    let alive = true;
    const read = () =>
      void listOutbox(userId)
        .then((r) => alive && setRecords(r))
        .catch(() => undefined);
    read();
    const off = onOutboxChange(read);
    return () => {
      alive = false;
      off();
    };
  }, [userId]);
  return records;
}
