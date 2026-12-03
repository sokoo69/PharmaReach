"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type {
  OfflineDayPlan,
  OfflineDoctor,
  OfflinePharmacy,
  OfflineProduct,
} from "@/modules/mpo/schema";
import { getOfflineDb, offlineSupported, type SyncMeta } from "./db";
import { onOfflineDataChange, readSyncMeta } from "./sync";

/** navigator.onLine as React state. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** Reads from IndexedDB and re-reads after every sync. `data` is null until the first read. */
function useOfflineQuery<T>(read: () => Promise<T>): { data: T | null; loading: boolean } {
  const [state, setState] = useState<{ data: T | null; loading: boolean }>({
    data: null,
    loading: true,
  });
  const run = useCallback(() => {
    read()
      .then((data) => setState({ data, loading: false }))
      .catch(() => setState({ data: null, loading: false }));
  }, [read]);
  useEffect(() => {
    run();
    return onOfflineDataChange(run);
  }, [run]);
  return state;
}

const readDoctors = async (): Promise<OfflineDoctor[]> =>
  offlineSupported() ? (await getOfflineDb()).getAllFromIndex("doctors", "byName") : [];
const readProducts = async (): Promise<OfflineProduct[]> =>
  offlineSupported() ? (await getOfflineDb()).getAllFromIndex("products", "byName") : [];
const readPharmacies = async (): Promise<OfflinePharmacy[]> =>
  offlineSupported() ? (await getOfflineDb()).getAllFromIndex("pharmacies", "byName") : [];
const readToday = async (): Promise<OfflineDayPlan | null> =>
  offlineSupported() ? ((await (await getOfflineDb()).getAll("plans"))[0] ?? null) : null;

export const useOfflineDoctors = () => useOfflineQuery(readDoctors);
export const useOfflineProducts = () => useOfflineQuery(readProducts);
export const useOfflinePharmacies = () => useOfflineQuery(readPharmacies);
/** The saved plan day (normally today; older if the device has not synced since). */
export const useOfflineToday = () => useOfflineQuery(readToday);
export const useSyncMeta = () => useOfflineQuery<SyncMeta | null>(readSyncMeta);
