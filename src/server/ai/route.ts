/**
 * Shortest order for a day's visits: nearest neighbour, then 2-opt. Distances are straight lines, so
 * it is a good order, not a road route. Pure and unit-tested; no LLM.
 */
import { haversineMeters, type LatLng } from "@/lib/geo";

/** One visit; a doctor may be met at any of several chambers. At least one place. */
export type RouteStop = { id: string; places: readonly LatLng[] };
export type Leg = {
  id: string;
  /** Index in RouteStop.places. */
  place: number;
  /** From the stop before it (or the start); null for the first stop without a start. */
  meters: number | null;
};
export type Route = { legs: Leg[]; meters: number };

type Point = { stop: RouteStop; place: number };
const at = (p: Point): LatLng => p.stop.places[p.place]!;

/** Ignores gains below a centimetre, which are only rounding. */
const EPSILON = 0.01;

function lengthOf(path: readonly Point[], start: LatLng | null): number {
  let total = 0;
  let from = start;
  for (const p of path) {
    if (from) total += haversineMeters(from, at(p));
    from = at(p);
  }
  return total;
}

function nearestPlace(stop: RouteStop, from: LatLng): { place: number; meters: number } {
  let best = { place: 0, meters: Infinity };
  stop.places.forEach((p, place) => {
    const meters = haversineMeters(from, p);
    if (meters < best.meters) best = { place, meters };
  });
  return best;
}

/** Always goes to the closest stop not visited yet. */
function nearestNeighbour(stops: readonly RouteStop[], first: Point | null, start: LatLng | null) {
  const path: Point[] = first ? [first] : [];
  const left = stops.filter((s) => s !== first?.stop);
  while (left.length) {
    const from = path.length ? at(path[path.length - 1]!) : start!;
    let pick = 0;
    let best = nearestPlace(left[0]!, from);
    for (let i = 1; i < left.length; i++) {
      const next = nearestPlace(left[i]!, from);
      if (next.meters < best.meters) [pick, best] = [i, next];
    }
    path.push({ stop: left.splice(pick, 1)[0]!, place: best.place });
  }
  return path;
}

/** The chamber that fits best between its neighbours, for every stop. */
function choosePlaces(path: Point[], start: LatLng | null): boolean {
  let better = false;
  path.forEach((p, i) => {
    const before = i ? at(path[i - 1]!) : start;
    const after = path[i + 1] ? at(path[i + 1]!) : null;
    const cost = (place: LatLng) =>
      (before ? haversineMeters(before, place) : 0) + (after ? haversineMeters(place, after) : 0);
    p.stop.places.forEach((place, j) => {
      if (cost(place) < cost(at(path[i]!)) - EPSILON) {
        path[i] = { stop: p.stop, place: j };
        better = true;
      }
    });
  });
  return better;
}

/** Reverses stretches of the path as long as that makes it shorter (the end is open). */
function twoOpt(path: Point[], start: LatLng | null): boolean {
  const distance = (a: LatLng | null, b: LatLng | null) => (a && b ? haversineMeters(a, b) : 0);
  let better = false;
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < path.length - 1; i++)
      for (let j = i + 1; j < path.length; j++) {
        const before = i ? at(path[i - 1]!) : start;
        const after = path[j + 1] ? at(path[j + 1]!) : null;
        const [a, b] = [at(path[i]!), at(path[j]!)];
        const gain =
          distance(before, a) + distance(b, after) - distance(before, b) - distance(a, after);
        if (gain > EPSILON) {
          path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse());
          again = better = true;
        }
      }
  }
  return better;
}

function improve(path: Point[], start: LatLng | null): Point[] {
  while ([twoOpt(path, start), choosePlaces(path, start)].some(Boolean));
  return path;
}

function toRoute(path: readonly Point[], start: LatLng | null): Route {
  return {
    legs: path.map((p, i) => {
      const from = i ? at(path[i - 1]!) : start;
      return { id: p.stop.id, place: p.place, meters: from && haversineMeters(from, at(p)) };
    }),
    meters: lengthOf(path, start),
  };
}

/** The stops in the order given, each at its best chamber. */
export function givenRoute(stops: readonly RouteStop[], start: LatLng | null): Route {
  const path = stops.map((stop) => ({ stop, place: 0 }));
  while (choosePlaces(path, start));
  return toRoute(path, start);
}

/**
 * The best order found, never longer than the order given. Without a start (nobody has checked in
 * yet) every stop is tried as the first.
 */
export function bestRoute(stops: readonly RouteStop[], start: LatLng | null): Route {
  const given = givenRoute(stops, start);
  if (stops.length < 2) return given;
  const byId = new Map(stops.map((stop) => [stop.id, stop]));
  const paths: Point[][] = [
    given.legs.map((l) => ({ stop: byId.get(l.id)!, place: l.place })),
    ...(start
      ? [nearestNeighbour(stops, null, start)]
      : stops.flatMap((stop) =>
          stop.places.map((_, place) => nearestNeighbour(stops, { stop, place }, null)),
        )),
  ];
  let best: Point[] = paths[0]!;
  let meters = Infinity;
  for (const path of paths) {
    const length = lengthOf(improve(path, start), start);
    if (length < meters - EPSILON) [best, meters] = [path, length];
  }
  return toRoute(best, start);
}
