"use client";

import type { OfflineBundle } from "@/modules/mpo/schema";
import { DEVICE_STORAGE_KEY } from "@/lib/device";
import {
  closeOfflineDb,
  getOfflineDb,
  offlineSupported,
  OFFLINE_DB_NAME,
  type SyncMeta,
} from "./db";

const STORES = ["doctors", "products", "pharmacies", "plans", "meta"] as const;

/** Automatic syncs are skipped when the last one is newer than this. "Sync now" always runs. */
export const SYNC_INTERVAL_MS = 15 * 60 * 1000;

export type SyncResult =
  | { status: "synced"; meta: SyncMeta }
  | { status: "fresh"; meta: SyncMeta }
  | { status: "offline" | "unsupported" | "signed_out" | "failed" };

// Components re-read IndexedDB when a sync finishes.
const listeners = new Set<() => void>();
export function onOfflineDataChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

export async function readSyncMeta(): Promise<SyncMeta | null> {
  if (!offlineSupported()) return null;
  return (await (await getOfflineDb()).get("meta", "sync")) ?? null;
}

/** Writes a bundle atomically: every store is replaced in one transaction. */
export async function saveBundle(bundle: OfflineBundle): Promise<SyncMeta> {
  const db = await getOfflineDb();
  const meta: SyncMeta = {
    userId: bundle.userId,
    tenantId: bundle.tenantId,
    syncedAt: new Date().toISOString(),
    counts: {
      doctors: bundle.doctors.length,
      products: bundle.products.length,
      todayItems: bundle.today.items.length,
      pharmacies: bundle.pharmacies.length,
    },
    rules: bundle.rules,
    sampleStock: bundle.sampleStock,
  };
  const tx = db.transaction(STORES, "readwrite");
  await Promise.all([
    tx.objectStore("doctors").clear(),
    tx.objectStore("products").clear(),
    tx.objectStore("pharmacies").clear(),
    tx.objectStore("plans").clear(),
  ]);
  await Promise.all([
    ...bundle.doctors.map((d) => tx.objectStore("doctors").put(d)),
    ...bundle.products.map((p) => tx.objectStore("products").put(p)),
    ...bundle.pharmacies.map((p) => tx.objectStore("pharmacies").put(p)),
    tx.objectStore("plans").put(bundle.today),
    tx.objectStore("meta").put(meta, "sync"),
  ]);
  await tx.done;
  return meta;
}

/**
 * Pulls the offline bundle and stores it. Data of another user/company on this device is replaced
 * as a whole (saveBundle clears every store), so it can never mix.
 */
export async function syncOffline(
  options: { force?: boolean; maxAgeMs?: number } = {},
): Promise<SyncResult> {
  if (!offlineSupported()) return { status: "unsupported" };
  const current = await readSyncMeta();
  const maxAge = options.maxAgeMs ?? SYNC_INTERVAL_MS;
  if (!options.force && current && Date.now() - Date.parse(current.syncedAt) < maxAge) {
    return { status: "fresh", meta: current };
  }
  if (!navigator.onLine) return { status: "offline" };
  try {
    const res = await fetch("/api/v1/me/offline-bundle", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.status === 401) {
      await clearOfflineData();
      return { status: "signed_out" };
    }
    if (!res.ok) return { status: "failed" };
    const { data } = (await res.json()) as { data: OfflineBundle };
    const meta = await saveBundle(data);
    notify();
    return { status: "synced", meta };
  } catch {
    return { status: "failed" };
  }
}

/**
 * Removes what this app stored on the device: master data in IndexedDB and the service worker's
 * caches (cached pages may show the previous user's screens). Run before signing out.
 * The write queue is kept unless `outbox` is set: unsynced visits must not vanish because a
 * session expired; each queued write carries its userId and is only sent for that user.
 */
export async function clearOfflineData(options: { outbox?: boolean } = {}): Promise<void> {
  if (offlineSupported()) {
    const db = await getOfflineDb().catch(() => null);
    if (db) {
      const tx = db.transaction(STORES, "readwrite");
      await Promise.all(STORES.map((name) => tx.objectStore(name).clear()));
      await tx.done;
      if (options.outbox) await db.clear("outbox");
    }
  }
  if (typeof caches !== "undefined") {
    const keys = await caches.keys();
    // Keep the precache (app shell, offline page): it holds no user data.
    await Promise.all(keys.filter((k) => !k.includes("precache")).map((k) => caches.delete(k)));
  }
  notify();
}

/**
 * Everything this app stored on the phone for the signed-in user, gone: the whole IndexedDB
 * database (outbox included), runtime caches (API responses, pages, photos) and web storage.
 * Kept: the device id (it identifies the phone, not the user) and the service worker precache
 * (app shell only, no user data; deleting it would break the offline page until reinstall).
 * Used at logout and when the server reports this device locked.
 */
export async function wipeLocalData(): Promise<void> {
  if (offlineSupported()) {
    await closeOfflineDb();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(OFFLINE_DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  }
  if (typeof caches !== "undefined") {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.includes("precache")).map((k) => caches.delete(k)));
  }
  try {
    const keep = localStorage.getItem(DEVICE_STORAGE_KEY);
    localStorage.clear();
    if (keep) localStorage.setItem(DEVICE_STORAGE_KEY, keep);
    sessionStorage.clear();
  } catch {
    // storage blocked: nothing stored there either
  }
  notify();
}

export { OFFLINE_DB_NAME };
