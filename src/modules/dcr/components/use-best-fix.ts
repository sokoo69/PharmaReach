"use client";

import { useEffect, useState } from "react";
import { betterFix, type Fix } from "../rules";

export type LocateError = "unsupported" | "denied" | "unavailable" | "timeout";
type State = { fix: Fix | null; error: LocateError | null };

const ERRORS: Record<number, LocateError> = { 1: "denied", 2: "unavailable", 3: "timeout" };

/**
 * Watches the GPS while mounted and keeps the most accurate fix so far: phones usually start with
 * a coarse network fix and sharpen over a few seconds. Stops watching on unmount.
 */
export function useBestFix(): State {
  const supported = typeof navigator !== "undefined" && "geolocation" in navigator;
  const [state, setState] = useState<State>({
    fix: null,
    error: supported ? null : "unsupported",
  });

  useEffect(() => {
    if (!supported) return;
    const id = navigator.geolocation.watchPosition(
      (pos) =>
        setState((s) => ({
          error: null,
          fix: betterFix(s.fix, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
          }),
        })),
      // Keep a fix we already have; only report an error while we have nothing.
      (err) =>
        setState((s) => (s.fix ? s : { fix: null, error: ERRORS[err.code] ?? "unavailable" })),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [supported]);

  return state;
}

/** A random id per installed app (localStorage), sent with check-ins for the one-device rule. */
export function deviceId(): string | undefined {
  try {
    let id = localStorage.getItem("pr-device-id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("pr-device-id", id);
    }
    return id;
  } catch {
    return undefined;
  }
}
