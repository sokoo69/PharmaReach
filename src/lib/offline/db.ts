"use client";

/**
 * IndexedDB for the MPO PWA (idb). Holds one user's data only: syncOffline() wipes it when a
 * different user (or company) signs in on the same device, and wipeLocalData() runs on sign-out.
 * The outbox store holds queued writes (src/lib/offline/outbox.ts); each record carries its userId,
 * and only the signed-in user's records are ever sent.
 */
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  OfflineDayPlan,
  OfflineDoctor,
  OfflinePharmacy,
  OfflineProduct,
  OfflineSampleLine,
} from "@/modules/mpo/schema";
import type { OutboxRecord } from "./outbox-types";

export const OFFLINE_DB_NAME = "pharmareach";
const VERSION = 3;

export type SyncMeta = {
  userId: string;
  tenantId: string;
  /** When this device last synced (ISO). */
  syncedAt: string;
  counts: { doctors: number; products: number; todayItems: number; pharmacies?: number };
  /** Company GPS rules at sync time (absent in data saved by older app versions). */
  rules?: { radiusM: number; maxAccuracyM: number; photoRequired?: boolean; sampleLimit?: number };
  /** The MPO's own sample stock at sync time (small, so it lives with the sync record). */
  sampleStock?: OfflineSampleLine[];
};

interface OfflineSchema extends DBSchema {
  doctors: { key: string; value: OfflineDoctor; indexes: { byName: string } };
  products: { key: string; value: OfflineProduct; indexes: { byName: string } };
  pharmacies: { key: string; value: OfflinePharmacy; indexes: { byName: string } };
  /** Keyed by Dhaka day; only today's plan is kept. */
  plans: { key: string; value: OfflineDayPlan };
  meta: { key: "sync"; value: SyncMeta };
  /** Queued writes, oldest first by createdAt. */
  outbox: { key: string; value: OutboxRecord; indexes: { byCreatedAt: number } };
}

export type OfflineDb = IDBPDatabase<OfflineSchema>;

let dbPromise: Promise<OfflineDb> | null = null;

export function offlineSupported(): boolean {
  return typeof indexedDB !== "undefined";
}

/** Closes the connection (needed before the database can be deleted). */
export async function closeOfflineDb(): Promise<void> {
  const open = dbPromise;
  dbPromise = null;
  if (open) (await open.catch(() => null))?.close();
}

export function getOfflineDb(): Promise<OfflineDb> {
  dbPromise ??= openDB<OfflineSchema>(OFFLINE_DB_NAME, VERSION, {
    // Each step runs once per device; existing installs keep their data.
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore("doctors", { keyPath: "id" }).createIndex("byName", "name");
        db.createObjectStore("products", { keyPath: "id" }).createIndex("byName", "name");
        db.createObjectStore("plans", { keyPath: "date" });
        db.createObjectStore("meta");
      }
      if (oldVersion < 2) {
        db.createObjectStore("outbox", { keyPath: "opId" }).createIndex("byCreatedAt", "createdAt");
      }
      if (oldVersion < 3) {
        db.createObjectStore("pharmacies", { keyPath: "id" }).createIndex("byName", "name");
      }
    },
    // Another tab upgraded the schema: drop this connection so it can proceed.
    blocking() {
      void dbPromise?.then((db) => db.close());
      dbPromise = null;
    },
  });
  return dbPromise;
}
