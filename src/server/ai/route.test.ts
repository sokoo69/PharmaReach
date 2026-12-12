import { describe, expect, it } from "vitest";
import { haversineMeters, type LatLng } from "@/lib/geo";
import { bestRoute, givenRoute, type RouteStop } from "./route";

/** Points on a grid of about 1 km around Dhanmondi. */
const p = (x: number, y: number): LatLng => ({ lat: 23.74 + y * 0.009, lng: 90.37 + x * 0.0098 });
const stop = (id: string, ...places: LatLng[]): RouteStop => ({ id, places });
const ids = (stops: RouteStop[], start: LatLng | null = null) =>
  bestRoute(stops, start).legs.map((l) => l.id);

/** Same numbers on every run. */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function permutations<T>(xs: T[]): T[][] {
  return xs.length < 2
    ? [xs]
    : xs.flatMap((x, i) =>
        permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]),
      );
}

describe("bestRoute", () => {
  it("puts stops along a road in order", () => {
    const road = [3, 0, 4, 1, 2].map((x) => stop(`s${x}`, p(x, 0)));
    expect(["s0s1s2s3s4", "s4s3s2s1s0"]).toContain(ids(road).join(""));
    expect(bestRoute(road, null).legs[0]!.meters).toBeNull();
    // From where the MPO is now, the end is open.
    expect(ids(road, p(5, 0))).toEqual(["s4", "s3", "s2", "s1", "s0"]);
    expect(bestRoute(road, p(5, 0)).legs[0]!.meters).toBeCloseTo(
      haversineMeters(p(5, 0), p(4, 0)),
      6,
    );
  });

  it("undoes the crossing nearest neighbour walks into", () => {
    // The nearest stop first (left) means walking back past the start to reach the far right.
    const stops = [stop("left", p(-1, 0)), stop("r1", p(1.1, 0)), stop("r2", p(3, 0))];
    expect(ids(stops, p(0, 0))).toEqual(["left", "r1", "r2"]);
    const far = [stop("near", p(1, 0)), stop("back", p(-1.5, 0)), stop("end", p(6, 0))];
    expect(ids(far, p(0, 0))).toEqual(["back", "near", "end"]);
  });

  it("is never longer than the plan, and close to the best possible order", () => {
    const next = random(7);
    let found = 0;
    let best = 0;
    for (let round = 0; round < 40; round++) {
      const stops = Array.from({ length: 6 }, (_, i) => stop(`s${i}`, p(next() * 10, next() * 10)));
      const start = round % 2 ? p(next() * 10, next() * 10) : null;
      const route = bestRoute(stops, start);
      expect([...route.legs.map((l) => l.id)].sort()).toEqual(stops.map((s) => s.id));
      expect(route.meters).toBeLessThanOrEqual(givenRoute(stops, start).meters + 0.01);
      expect(route.legs.reduce((s, l) => s + (l.meters ?? 0), 0)).toBeCloseTo(route.meters, 3);
      found += route.meters;
      best += Math.min(...permutations(stops).map((o) => givenRoute(o, start).meters));
    }
    expect(found / best).toBeLessThan(1.02);
  });

  it("picks the chamber that is on the way", () => {
    const stops = [stop("a", p(0, 0)), stop("two", p(9, 9), p(1, 0)), stop("b", p(2, 0))];
    const route = bestRoute(stops, p(-1, 0));
    expect(route.legs.map((l) => [l.id, l.place])).toEqual([
      ["a", 0],
      ["two", 1],
      ["b", 0],
    ]);
  });

  it("copes with nothing, one stop, and stops at the same place", () => {
    expect(bestRoute([], null)).toEqual({ legs: [], meters: 0 });
    expect(ids([stop("only", p(0, 0))])).toEqual(["only"]);
    const same = ["a", "b", "c"].map((id) => stop(id, p(1, 1)));
    expect(bestRoute(same, null)).toMatchObject({ meters: 0 });
    expect(ids(same)).toEqual(["a", "b", "c"]);
  });
});
