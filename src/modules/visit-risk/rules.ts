/**
 * Fake-visit signals and the risk score. Pure; unit-tested in rules.test.ts.
 *
 * A web app cannot follow a phone in the background, so every signal comes from the points where
 * the MPO checked in and out. A signal is a reason to look, not proof: a manager decides.
 */
import { haversineMeters, type LatLng } from "@/lib/geo";

export const SIGNAL_KINDS = ["DISTANCE", "SPEED", "MOCK_LOCATION", "PHOTO_TIME", "DEVICE"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

export type Signal =
  | { kind: "DISTANCE"; points: number; distanceM: number; radiusM: number }
  /** From the previous check-in of the same person. */
  | { kind: "SPEED"; points: number; km: number; minutes: number; kmh: number; fromDcrId: string }
  | { kind: "MOCK_LOCATION"; points: number; why: "zero_accuracy" | "repeated" | "same_in_out" }
  /** The picture is this many minutes older than the check-in, or newer than the check-out. */
  | { kind: "PHOTO_TIME"; points: number; why: "before" | "after"; minutes: number }
  | { kind: "DEVICE"; points: number; why: "unknown" | "missing" | "shared" };

/** From this score a visit is listed for review; from HIGH_FROM its manager is also told. */
export const FLAG_FROM = 30;
export const HIGH_FROM = 60;

/** Faster than any road trip between two chambers in Bangladesh. */
export const MAX_SPEED_KMH = 120;
/** Below this, GPS noise and a short wait can look like any speed. */
export const MIN_SPEED_DISTANCE_M = 1000;
/** A phone that claims a worse fix than this does not get the benefit of the doubt for all of it. */
const MAX_ACCURACY_ALLOWANCE_M = 500;
const FASTEST_KMH = 9999;
const FAR_M = 1000;
/** Clock differences and a photo taken at the door are normal. */
export const PHOTO_SLACK_MIN = 10;
const DAY_MIN = 24 * 60;

const POINTS = {
  distanceEdge: 15,
  distanceOutside: 35,
  distanceFar: 60,
  speed: 50,
  speedExtreme: 70,
  zeroAccuracy: 50,
  repeated: 40,
  sameInOut: 15,
  photo: 30,
  photoOtherDay: 50,
  deviceMissing: 15,
  deviceUnknown: 40,
  deviceShared: 50,
} as const;

export type CheckInPoint = LatLng & { at: Date; accuracyM: number };

const allowance = (p: CheckInPoint) => Math.min(Math.max(p.accuracyM, 0), MAX_ACCURACY_ALLOWANCE_M);

/**
 * The slowest speed that explains two consecutive check-ins: straight-line distance, less what the
 * reported accuracy of both fixes allows, over the time between them. Real roads are longer, so
 * the true speed was higher. Two check-ins in the same second count as one second apart.
 */
export function travelSpeed(
  from: CheckInPoint,
  to: CheckInPoint,
): { distanceM: number; minutes: number; kmh: number } {
  const distanceM = Math.max(0, haversineMeters(from, to) - allowance(from) - allowance(to));
  const seconds = Math.max(1, (to.at.getTime() - from.at.getTime()) / 1000);
  return {
    distanceM,
    minutes: seconds / 60,
    kmh: Math.min(FASTEST_KMH, (distanceM / seconds) * 3.6),
  };
}

export const isImpossibleSpeed = (s: { distanceM: number; kmh: number }): boolean =>
  s.distanceM >= MIN_SPEED_DISTANCE_M && s.kmh > MAX_SPEED_KMH;

export type VisitFacts = {
  checkIn: CheckInPoint;
  checkOutAt: Date | null;
  distanceM: number | null;
  /** The company radius in force at check-in; 0 = not known (old rows). */
  radiusM: number;
  previous: (CheckInPoint & { id: string }) | null;
  zeroAccuracy: boolean;
  repeatedCoords: boolean;
  sameInOut: boolean;
  /** When the picture was made: the file's own time if the phone gave it. */
  photoAt: Date | null;
  device: "ok" | "unknown" | "missing" | "shared";
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function signalsOf(v: VisitFacts): Signal[] {
  const out: Signal[] = [];

  if (v.distanceM !== null && v.radiusM > 0 && v.distanceM > v.radiusM) {
    const points =
      v.distanceM - allowance(v.checkIn) <= v.radiusM
        ? POINTS.distanceEdge
        : v.distanceM >= FAR_M
          ? POINTS.distanceFar
          : POINTS.distanceOutside;
    out.push({ kind: "DISTANCE", points, distanceM: v.distanceM, radiusM: v.radiusM });
  }

  if (v.previous) {
    const s = travelSpeed(v.previous, v.checkIn);
    if (isImpossibleSpeed(s)) {
      out.push({
        kind: "SPEED",
        points: s.kmh > 2.5 * MAX_SPEED_KMH ? POINTS.speedExtreme : POINTS.speed,
        km: round1(s.distanceM / 1000),
        minutes: round1(s.minutes),
        kmh: Math.round(s.kmh),
        fromDcrId: v.previous.id,
      });
    }
  }

  // One cause, several symptoms: only the strongest location signal counts.
  if (v.zeroAccuracy)
    out.push({ kind: "MOCK_LOCATION", points: POINTS.zeroAccuracy, why: "zero_accuracy" });
  else if (v.repeatedCoords)
    out.push({ kind: "MOCK_LOCATION", points: POINTS.repeated, why: "repeated" });
  else if (v.sameInOut)
    out.push({ kind: "MOCK_LOCATION", points: POINTS.sameInOut, why: "same_in_out" });

  if (v.photoAt) {
    const before = (v.checkIn.at.getTime() - v.photoAt.getTime()) / 60_000;
    const after = v.checkOutAt ? (v.photoAt.getTime() - v.checkOutAt.getTime()) / 60_000 : 0;
    const minutes = Math.max(before, after);
    if (minutes > PHOTO_SLACK_MIN) {
      out.push({
        kind: "PHOTO_TIME",
        points: minutes >= DAY_MIN ? POINTS.photoOtherDay : POINTS.photo,
        why: before >= after ? "before" : "after",
        minutes: Math.round(minutes),
      });
    }
  }

  if (v.device !== "ok") {
    const points = {
      unknown: POINTS.deviceUnknown,
      missing: POINTS.deviceMissing,
      shared: POINTS.deviceShared,
    }[v.device];
    out.push({ kind: "DEVICE", points, why: v.device });
  }
  return out;
}

/** 0-100: the points of every signal, capped. */
export const scoreOf = (signals: readonly Signal[]): number =>
  Math.min(
    100,
    signals.reduce((n, s) => n + s.points, 0),
  );

export const levelOf = (score: number): "HIGH" | "MEDIUM" =>
  score >= HIGH_FROM ? "HIGH" : "MEDIUM";
