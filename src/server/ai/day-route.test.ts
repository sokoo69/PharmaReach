import { describe, expect, it } from "vitest";
import type { Chamber } from "@/modules/doctors/schema";
import { chambersOn, planDay, type PlannedVisit } from "./day-route";

const at = (x: number) => ({ lat: 23.74, lng: 90.37 + x * 0.0098 });
const visit = (id: string, x: number): PlannedVisit => ({
  id,
  places: [{ name: id, hours: [], closed: false, ...at(x) }],
});

describe("planDay", () => {
  it("orders what is left from the last check-in", () => {
    const items = [visit("a", 0), visit("far", 9), visit("b", 1), visit("c", 2), visit("d", 3)];
    const route = planDay(items, [
      { planItemId: "c", ...at(2) },
      { planItemId: "c", ...at(2) },
      { planItemId: null, ...at(-1) },
    ]);
    expect(route.visited).toEqual(["c"]);
    expect(route.stops.map((s) => s.id)).toEqual(["a", "b", "d", "far"]);
    expect(route.fromLastCheckIn).toBe(true);
    expect(route.stops[0]!.meters).toBeGreaterThan(900);
    expect(route.meters).toBeLessThan(route.plannedMeters);
  });

  it("keeps visits without a place, and ignores visits of another plan", () => {
    const route = planDay(
      [{ id: "nowhere", places: [] }, visit("a", 0)],
      [{ planItemId: "someone else's", ...at(0) }],
    );
    expect(route).toMatchObject({ visited: [], unplaced: ["nowhere"] });
    expect(route.stops.map((s) => s.id)).toEqual(["a"]);
    expect(planDay([], [])).toMatchObject({ stops: [], meters: 0, fromLastCheckIn: false });
  });
});

describe("chambersOn", () => {
  const chamber = (name: string, hours: Chamber["hours"]): Chamber => ({
    id: name,
    name,
    address: "",
    ...at(0),
    hours,
  });
  const saturday = chamber("Sat", [
    { days: ["SAT"], from: "18:00", to: "21:00" },
    { days: ["SAT", "SUN"], from: "09:00", to: "11:00" },
  ]);
  const monday = chamber("Mon", [{ days: ["MON"], from: "18:00", to: "21:00" }]);

  it("takes the chambers open that day, with that day's hours", () => {
    expect(chambersOn([saturday, monday], "2026-12-12")).toMatchObject([
      {
        name: "Sat",
        closed: false,
        hours: [
          { from: "09:00", to: "11:00" },
          { from: "18:00", to: "21:00" },
        ],
      },
    ]);
  });

  it("falls back to all of them, marked closed", () => {
    expect(chambersOn([saturday, monday], "2026-12-15")).toMatchObject([
      { name: "Sat", closed: true, hours: [] },
      { name: "Mon", closed: true, hours: [] },
    ]);
  });
});
