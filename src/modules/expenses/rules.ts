/**
 * DA/TA rules. Pure, unit-tested in rules.test.ts. The route is the day's valid check-ins in time
 * order; TA pays the straight-line (haversine) km between consecutive check-ins. Money is exact:
 * rates are decimal strings converted to whole paisa, km is kept in whole tenths.
 */
import { addDays } from "@/lib/dates";
import { haversineMeters, type LatLng } from "@/lib/geo";
import { fromPaisa, toPaisa } from "@/modules/orders/rules";

/** A claim can be submitted for today or up to this many days back. */
export const EXPENSE_SUBMIT_DAYS = 7;

export type ExpenseRates = {
  daHeadquarter: string;
  daOutstation: string;
  outstationKm: number;
  taPerKm: string;
  maxKmPerDay: number;
};

export type RouteStop = LatLng & { at: string };

export type ExpenseCalc = {
  visits: number;
  /** km of each leg (stop i-1 → stop i), one decimal; legs.length = visits - 1. */
  legs: string[];
  /** Route km before the cap, and the km paid. */
  routeKm: string;
  km: string;
  capped: boolean;
  outstation: boolean;
  da: string;
  ta: string;
  total: string;
};

/** metres → whole tenths of a km (100 m), rounded half up. */
const tenths = (m: number) => Math.round(m / 100);
const kmText = (t: number) => `${Math.floor(t / 10)}.${t % 10}`;

/** Stops in time order (ties keep input order). */
export function orderRoute<T extends RouteStop>(stops: readonly T[]): T[] {
  return [...stops].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function calcExpense(stops: readonly RouteStop[], rates: ExpenseRates): ExpenseCalc {
  const route = orderRoute(stops);
  const legsM = route.slice(1).map((p, i) => haversineMeters(route[i], p));
  // Total from the exact leg lengths, rounded once, so per-leg rounding never adds up.
  const routeT = tenths(legsM.reduce((s, m) => s + m, 0));
  const capT = rates.maxKmPerDay * 10;
  const capped = capT > 0 && routeT > capT;
  const kmT = capped ? capT : routeT;
  const worked = route.length > 0;
  const outstation = worked && rates.outstationKm > 0 && kmT >= rates.outstationKm * 10;
  const da = !worked ? 0 : toPaisa(outstation ? rates.daOutstation : rates.daHeadquarter);
  const ta = Math.round((kmT * toPaisa(rates.taPerKm)) / 10);
  return {
    visits: route.length,
    legs: legsM.map((m) => kmText(tenths(m))),
    routeKm: kmText(routeT),
    km: kmText(kmT),
    capped,
    outstation,
    da: fromPaisa(da),
    ta: fromPaisa(ta),
    total: fromPaisa(da + ta),
  };
}

export type SubmitCheck =
  { ok: true } | { ok: false; reason: "future_day" | "too_old" | "no_visits" | "already_approved" };

/** Today or up to EXPENSE_SUBMIT_DAYS back, with at least one valid visit, not yet approved. */
export function checkSubmit(input: {
  day: string;
  today: string;
  visits: number;
  status: "SUBMITTED" | "APPROVED" | "REJECTED" | null;
}): SubmitCheck {
  if (input.day > input.today) return { ok: false, reason: "future_day" };
  if (input.day < addDays(input.today, -EXPENSE_SUBMIT_DAYS))
    return { ok: false, reason: "too_old" };
  if (input.status === "APPROVED") return { ok: false, reason: "already_approved" };
  if (input.visits === 0) return { ok: false, reason: "no_visits" };
  return { ok: true };
}
