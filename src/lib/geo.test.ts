import { describe, expect, it } from "vitest";
import { haversineMeters, inBangladesh } from "./geo";

const shahbagh = { lat: 23.7383, lng: 90.3958 };

describe("haversineMeters", () => {
  it("is zero for the same point", () => {
    expect(haversineMeters(shahbagh, shahbagh)).toBe(0);
  });

  it("is symmetric", () => {
    const gulshan = { lat: 23.7925, lng: 90.4078 };
    expect(haversineMeters(shahbagh, gulshan)).toBeCloseTo(haversineMeters(gulshan, shahbagh), 6);
  });

  it("measures one degree of longitude on the equator as ~111.195 km", () => {
    expect(haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195.08, 0);
  });

  it("measures one degree of latitude as ~111.195 km anywhere", () => {
    expect(haversineMeters({ lat: 23, lng: 90 }, { lat: 24, lng: 90 })).toBeCloseTo(111_195.08, 0);
  });

  it("shrinks longitude degrees with latitude (cos 23.7°) in Dhaka", () => {
    const d = haversineMeters({ lat: 23.7, lng: 90 }, { lat: 23.7, lng: 91 });
    expect(d).toBeCloseTo(111_195.08 * Math.cos((23.7 * Math.PI) / 180), -1); // within ~10 m
  });

  it("resolves check-in scale distances to the metre", () => {
    // 0.0009° of latitude ≈ 100.08 m: the edge of a default 100 m radius.
    expect(
      haversineMeters(shahbagh, { lat: shahbagh.lat + 0.0009, lng: shahbagh.lng }),
    ).toBeCloseTo(100.08, 1);
    // 0.0001° of longitude in Dhaka ≈ 10.18 m.
    expect(
      haversineMeters(shahbagh, { lat: shahbagh.lat, lng: shahbagh.lng + 0.0001 }),
    ).toBeCloseTo(10.18, 1);
  });

  it("agrees with a flat-earth estimate over city distances (Shahbagh to Gulshan-2, ~6.58 km)", () => {
    const gulshan2 = { lat: 23.7949, lng: 90.4146 };
    const metersPerDeg = 111_195.08;
    const midLat = ((shahbagh.lat + gulshan2.lat) / 2) * (Math.PI / 180);
    const dy = (gulshan2.lat - shahbagh.lat) * metersPerDeg;
    const dx = (gulshan2.lng - shahbagh.lng) * metersPerDeg * Math.cos(midLat);
    const flat = Math.hypot(dx, dy);
    expect(haversineMeters(shahbagh, gulshan2)).toBeCloseTo(flat, -1); // within ~5 m over 6.6 km
    expect(flat).toBeCloseTo(6_578, -1);
  });

  it("handles antipodal points without NaN (half the circumference)", () => {
    expect(haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })).toBeCloseTo(
      Math.PI * 6_371_008.8,
      0,
    );
  });

  it("works across the antimeridian", () => {
    expect(haversineMeters({ lat: 0, lng: 179.9995 }, { lat: 0, lng: -179.9995 })).toBeCloseTo(
      111.2,
      0,
    );
  });
});

describe("inBangladesh", () => {
  it("accepts Dhaka and rejects swapped coordinates", () => {
    expect(inBangladesh(shahbagh)).toBe(true);
    expect(inBangladesh({ lat: 90.3958, lng: 23.7383 })).toBe(false);
  });
});
