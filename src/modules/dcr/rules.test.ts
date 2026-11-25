import { describe, expect, it } from "vitest";
import { betterFix, evaluateFix, nearest, sameCoords } from "./rules";

const chamber = { lat: 23.7383, lng: 90.3958 };
const rules = { radiusM: 100, maxAccuracyM: 50 };
/** A point `m` metres north of the chamber (1 m ≈ 1/111195.08 °). */
const north = (m: number) => ({ lat: chamber.lat + m / 111_195.08, lng: chamber.lng });

describe("evaluateFix", () => {
  it("is valid inside the radius with good accuracy", () => {
    expect(evaluateFix({ ...north(40), accuracyM: 12 }, chamber, rules)).toEqual({
      distanceM: 40,
      withinRadius: true,
      accuracyOk: true,
      zeroAccuracy: false,
      valid: true,
      reasons: [],
    });
  });

  it("includes the radius boundary and rejects just beyond it", () => {
    expect(evaluateFix({ ...north(100), accuracyM: 10 }, chamber, rules).valid).toBe(true);
    expect(evaluateFix({ ...north(101), accuracyM: 10 }, chamber, rules)).toMatchObject({
      distanceM: 101,
      valid: false,
      reasons: ["OUTSIDE_RADIUS"],
    });
  });

  it("includes the accuracy boundary and rejects a worse fix", () => {
    expect(evaluateFix({ ...north(10), accuracyM: 50 }, chamber, rules).valid).toBe(true);
    expect(evaluateFix({ ...north(10), accuracyM: 50.5 }, chamber, rules).reasons).toEqual([
      "LOW_ACCURACY",
    ]);
  });

  it("treats zero accuracy as no real measurement: invalid and flagged", () => {
    expect(evaluateFix({ ...chamber, accuracyM: 0 }, chamber, rules)).toMatchObject({
      distanceM: 0,
      zeroAccuracy: true,
      accuracyOk: false,
      valid: false,
      reasons: ["LOW_ACCURACY"],
    });
  });

  it("reports both reasons when both rules fail", () => {
    expect(evaluateFix({ ...north(2_000), accuracyM: 300 }, chamber, rules).reasons).toEqual([
      "OUTSIDE_RADIUS",
      "LOW_ACCURACY",
    ]);
  });

  it("uses the company's own radius and accuracy", () => {
    const strict = { radiusM: 30, maxAccuracyM: 10 };
    expect(evaluateFix({ ...north(40), accuracyM: 12 }, chamber, strict).reasons).toEqual([
      "OUTSIDE_RADIUS",
      "LOW_ACCURACY",
    ]);
  });
});

describe("nearest", () => {
  it("picks the closest chamber, or null when there is none", () => {
    const a = { id: "a", ...north(500) };
    const b = { id: "b", ...north(80) };
    expect(nearest(chamber, [a, b])?.id).toBe("b");
    expect(nearest(chamber, [])).toBeNull();
  });
});

describe("sameCoords", () => {
  it("is exact: one last-digit difference is a different fix", () => {
    expect(sameCoords({ lat: 23.7383, lng: 90.3958 }, { lat: 23.7383, lng: 90.3958 })).toBe(true);
    expect(sameCoords({ lat: 23.7383, lng: 90.3958 }, { lat: 23.7383001, lng: 90.3958 })).toBe(
      false,
    );
  });
});

describe("betterFix", () => {
  const fix = (accuracyM: number) => ({ ...chamber, accuracyM });
  it("keeps the more accurate fix while locating", () => {
    expect(betterFix(fix(30), fix(12)).accuracyM).toBe(12);
    expect(betterFix(fix(12), fix(30)).accuracyM).toBe(12);
    expect(betterFix(null, fix(30)).accuracyM).toBe(30);
  });
  it("never lets a zero-accuracy fix replace a real one", () => {
    expect(betterFix(fix(40), fix(0)).accuracyM).toBe(40);
    expect(betterFix(fix(0), fix(40)).accuracyM).toBe(40);
  });
});
