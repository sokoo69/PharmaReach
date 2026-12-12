import { describe, expect, it } from "vitest";
import {
  FLAG_FROM,
  HIGH_FROM,
  isImpossibleSpeed,
  levelOf,
  scoreOf,
  signalsOf,
  travelSpeed,
  type CheckInPoint,
  type VisitFacts,
} from "./rules";

const START = new Date("2026-12-12T04:00:00Z");
/** Metres per degree of latitude on the sphere used by haversineMeters. */
const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
/** A check-in `north` metres from the first one, `minutes` later. */
const point = (north: number, minutes: number, accuracyM = 0): CheckInPoint => ({
  lat: 23.7 + north / M_PER_DEG,
  lng: 90.4,
  at: new Date(START.getTime() + minutes * 60_000),
  accuracyM,
});
const first = point(0, 0);
const speedSignal = (to: CheckInPoint, from = first) => {
  const s = travelSpeed(from, to);
  return { kmh: Math.round(s.kmh), flagged: isImpossibleSpeed(s) };
};

describe("speed between consecutive check-ins", () => {
  it("is distance over time", () => {
    const s = travelSpeed(first, point(10_000, 30));
    expect(s.distanceM).toBeCloseTo(10_000, 0);
    expect(s.minutes).toBe(30);
    expect(s.kmh).toBeCloseTo(20, 2);
  });

  it("accepts city traffic and a fast highway trip", () => {
    expect(speedSignal(point(5_000, 25))).toEqual({ kmh: 12, flagged: false });
    expect(speedSignal(point(60_000, 40))).toEqual({ kmh: 90, flagged: false });
  });

  it("flags only above 120 km/h", () => {
    expect(speedSignal(point(19_900, 10))).toEqual({ kmh: 119, flagged: false });
    expect(speedSignal(point(20_200, 10))).toEqual({ kmh: 121, flagged: true });
  });

  it("flags Dhaka to Chattogram in an hour", () => {
    const dhaka = { lat: 23.8103, lng: 90.4125, at: START, accuracyM: 10 };
    const ctg = { lat: 22.3569, lng: 91.7832, at: point(0, 60).at, accuracyM: 10 };
    const s = travelSpeed(dhaka, ctg);
    expect(s.distanceM / 1000).toBeGreaterThan(205);
    expect(isImpossibleSpeed(s)).toBe(true);
  });

  it("ignores short distances, whatever the time between", () => {
    // Next-door pharmacies, checked in seconds apart.
    expect(speedSignal(point(900, 0.1)).flagged).toBe(false);
    expect(speedSignal(point(1_100, 0.1)).flagged).toBe(true);
  });

  it("gives the benefit of the reported accuracy, up to 500 m per fix", () => {
    // 1.3 km apart in 30 s, but each fix may be 200 m off: 900 m left.
    expect(speedSignal(point(1_300, 0.5, 200), point(0, 0, 200)).flagged).toBe(false);
    // Claiming 50 km accuracy does not hide a 10 km jump.
    expect(speedSignal(point(10_000, 1, 50_000), point(0, 0, 50_000))).toEqual({
      kmh: 540,
      flagged: true,
    });
    // A negative accuracy never adds distance.
    expect(travelSpeed(point(0, 0, -100), point(2_000, 5)).distanceM).toBeCloseTo(2_000, 0);
  });

  it("handles the same second and a clock that went back without dividing by zero", () => {
    expect(speedSignal(point(5_000, 0))).toEqual({ kmh: 9999, flagged: true });
    expect(speedSignal(point(5_000, -10))).toEqual({ kmh: 9999, flagged: true });
    expect(speedSignal(point(0, 0))).toEqual({ kmh: 0, flagged: false });
  });

  it("does not flag the first check-in of the next morning", () => {
    expect(speedSignal(point(250_000, 14 * 60)).flagged).toBe(false);
  });
});

const good: VisitFacts = {
  checkIn: { ...point(0, 60), accuracyM: 12 },
  checkOutAt: point(0, 75).at,
  distanceM: 40,
  radiusM: 100,
  previous: { ...point(-3_000, 30), accuracyM: 12, id: "prev" },
  zeroAccuracy: false,
  repeatedCoords: false,
  sameInOut: false,
  photoAt: point(0, 63).at,
  device: "ok",
};
const only = (change: Partial<VisitFacts>) => {
  const signals = signalsOf({ ...good, ...change });
  expect(signals).toHaveLength(1);
  return signals[0]!;
};

describe("signals and score", () => {
  it("finds nothing in an ordinary visit", () => {
    expect(signalsOf(good)).toEqual([]);
    expect(scoreOf([])).toBe(0);
    expect(signalsOf({ ...good, previous: null, photoAt: null, checkOutAt: null })).toEqual([]);
  });

  it("weighs distance by how far outside the radius", () => {
    expect(only({ distanceM: 108 }).points).toBeLessThan(FLAG_FROM); // within 12 m accuracy
    expect(only({ distanceM: 250 })).toMatchObject({ kind: "DISTANCE", points: 35 });
    expect(only({ distanceM: 4_000 }).points).toBeGreaterThanOrEqual(HIGH_FROM);
    expect(signalsOf({ ...good, distanceM: 4_000, radiusM: 0 })).toEqual([]); // rule not known
  });

  it("reports the jump from the previous check-in", () => {
    const s = only({ previous: { ...point(-30_000, 55), accuracyM: 12, id: "prev" } });
    expect(s).toMatchObject({ kind: "SPEED", km: 30, minutes: 5, kmh: 360, fromDcrId: "prev" });
  });

  it("counts one mock-location signal, the strongest", () => {
    expect(only({ zeroAccuracy: true, repeatedCoords: true, sameInOut: true })).toMatchObject({
      why: "zero_accuracy",
    });
    expect(only({ repeatedCoords: true, sameInOut: true })).toMatchObject({ why: "repeated" });
    expect(only({ sameInOut: true }).points).toBeLessThan(FLAG_FROM);
  });

  it("compares the photo with the visit", () => {
    expect(signalsOf({ ...good, photoAt: point(0, 52).at })).toEqual([]);
    expect(only({ photoAt: point(0, 30).at })).toMatchObject({ why: "before", minutes: 30 });
    expect(only({ photoAt: point(0, 60 - 3 * 24 * 60).at }).points).toBe(50);
    expect(only({ photoAt: point(0, 100).at })).toMatchObject({ why: "after", minutes: 25 });
    // Still open: a photo after the check-in is simply a photo.
    expect(signalsOf({ ...good, checkOutAt: null, photoAt: point(0, 100).at })).toEqual([]);
  });

  it("adds up and stops at 100", () => {
    const all = signalsOf({
      ...good,
      distanceM: 5_000,
      zeroAccuracy: true,
      device: "shared",
      previous: { ...point(-30_000, 55), accuracyM: 12, id: "prev" },
    });
    expect(all.map((s) => s.kind)).toEqual(["DISTANCE", "SPEED", "MOCK_LOCATION", "DEVICE"]);
    expect(scoreOf(all)).toBe(100);
    expect(levelOf(59)).toBe("MEDIUM");
    expect(levelOf(60)).toBe("HIGH");
  });
});
