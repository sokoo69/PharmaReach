/**
 * GPS check-in rules. Pure (shared by server and client preview), unit-tested in rules.test.ts.
 * The server's evaluation is the one stored; the client only previews it.
 */
import { haversineMeters, type LatLng } from "@/lib/geo";
import type { InvalidReason } from "./schema";

export type Fix = LatLng & { accuracyM: number };
export type GpsRules = { radiusM: number; maxAccuracyM: number };

export type FixEvaluation = {
  /** Rounded to the metre. */
  distanceM: number;
  withinRadius: boolean;
  accuracyOk: boolean;
  zeroAccuracy: boolean;
  valid: boolean;
  reasons: InvalidReason[];
};

/**
 * Valid when the fix is inside the radius AND its reported accuracy is at least as good as required.
 * An accuracy of 0 (or less) is not a real measurement: it fails the accuracy rule and is flagged.
 */
export function evaluateFix(fix: Fix, target: LatLng, rules: GpsRules): FixEvaluation {
  const distanceM = Math.round(haversineMeters(fix, target));
  const zeroAccuracy = !(fix.accuracyM > 0);
  const withinRadius = distanceM <= rules.radiusM;
  const accuracyOk = !zeroAccuracy && fix.accuracyM <= rules.maxAccuracyM;
  const reasons: InvalidReason[] = [];
  if (!withinRadius) reasons.push("OUTSIDE_RADIUS");
  if (!accuracyOk) reasons.push("LOW_ACCURACY");
  return {
    distanceM,
    withinRadius,
    accuracyOk,
    zeroAccuracy,
    valid: reasons.length === 0,
    reasons,
  };
}

/** The nearest of several places (a doctor's chambers) to a fix, or null if there are none. */
export function nearest<T extends LatLng>(fix: LatLng, places: readonly T[]): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const p of places) {
    const d = haversineMeters(fix, p);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/**
 * Exact coordinate equality. Real GPS jitters in the last decimals between two fixes; identical
 * values across separate check-ins suggest a mocked location.
 */
export const sameCoords = (a: LatLng, b: LatLng): boolean => a.lat === b.lat && a.lng === b.lng;

/**
 * Picks the better of two fixes while the phone is still locating: lower accuracy radius wins;
 * a zero-accuracy fix never replaces a real one.
 */
export function betterFix(current: Fix | null, next: Fix): Fix {
  if (!current) return next;
  if (!(next.accuracyM > 0)) return current.accuracyM > 0 ? current : next;
  if (!(current.accuracyM > 0)) return next;
  return next.accuracyM < current.accuracyM ? next : current;
}
