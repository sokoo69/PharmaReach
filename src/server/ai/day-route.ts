/** Order of an MPO's planned visits for one day. Pure; what it needs is read by the caller. */
import type { LatLng } from "@/lib/geo";
import { weekdayOf } from "@/modules/attendance/rules";
import type { Chamber } from "@/modules/doctors/schema";
import type { DayRoute, RoutePlace } from "@/modules/mpo/schema";
import { bestRoute, givenRoute } from "./route";
import { openOn } from "./next-best";

export type PlannedVisit = { id: string; places: (RoutePlace & LatLng)[] };
/** Today's check-ins, oldest first. */
export type CheckIn = LatLng & { planItemId: string | null };

/** Where a doctor can be met on a day: the chambers open then, or all of them when none is. */
export function chambersOn(chambers: readonly Chamber[], day: string): PlannedVisit["places"] {
  const weekday = weekdayOf(day);
  const open = chambers.filter((c) => openOn(c.hours, weekday));
  return (open.length ? open : chambers).map((c) => ({
    name: c.name,
    lat: c.lat,
    lng: c.lng,
    hours: c.hours
      .filter((h) => h.days.includes(weekday))
      .map(({ from, to }) => ({ from, to }))
      .sort((a, b) => a.from.localeCompare(b.from)),
    closed: !open.length,
  }));
}

/**
 * The visits already made, in the order they were made, then the shortest order for the rest from
 * the last check-in (or from any of them before the first). Visits without a place come last.
 */
export function planDay(items: readonly PlannedVisit[], checkIns: readonly CheckIn[]): DayRoute {
  const known = new Set(items.map((i) => i.id));
  const visited = [...new Set(checkIns.flatMap((c) => c.planItemId ?? []))].filter((id) =>
    known.has(id),
  );
  const left = items.filter((i) => !visited.includes(i.id));
  const stops = left.filter((i) => i.places.length);
  const here = checkIns.at(-1);
  const start = here ? { lat: here.lat, lng: here.lng } : null;
  const route = bestRoute(stops, start);
  const placesOf = new Map(stops.map((s) => [s.id, s.places]));
  return {
    visited,
    stops: route.legs.map((leg) => {
      const { name, hours, closed } = placesOf.get(leg.id)![leg.place]!;
      return {
        id: leg.id,
        place: { name, hours, closed },
        meters: leg.meters === null ? null : Math.round(leg.meters),
      };
    }),
    unplaced: left.filter((i) => !i.places.length).map((i) => i.id),
    meters: Math.round(route.meters),
    plannedMeters: Math.round(givenRoute(stops, start).meters),
    fromLastCheckIn: start !== null,
  };
}
