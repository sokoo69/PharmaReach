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

export const CLAIM_STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "REIMBURSED"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** Rejection must say why (shown to the MPO). */
export const MIN_REJECT_NOTE = 3;

export type SubmitCheck =
  { ok: true } | { ok: false; reason: "future_day" | "too_old" | "no_visits" | "already_approved" };

/** Today or up to EXPENSE_SUBMIT_DAYS back, with at least one valid visit, not yet approved. */
export function checkSubmit(input: {
  day: string;
  today: string;
  visits: number;
  status: ClaimStatus | null;
}): SubmitCheck {
  if (input.day > input.today) return { ok: false, reason: "future_day" };
  if (input.day < addDays(input.today, -EXPENSE_SUBMIT_DAYS))
    return { ok: false, reason: "too_old" };
  // Approved or already paid: the amounts are final.
  if (input.status === "APPROVED" || input.status === "REIMBURSED")
    return { ok: false, reason: "already_approved" };
  if (input.visits === 0) return { ok: false, reason: "no_visits" };
  return { ok: true };
}

/** One (MPO, status) aggregate from the database: count and Decimal sums as strings. */
export type SummaryGroup = {
  mpoId: string;
  status: ClaimStatus;
  count: number;
  km: string;
  da: string;
  ta: string;
  total: string;
};

/**
 * An MPO's month. Claimed figures (days, km, DA, TA, total) leave out rejected claims; the total
 * splits by stage: pending (awaiting the manager), payable (approved, not yet paid), reimbursed.
 */
export type MpoMonthSummary = {
  mpoId: string;
  counts: Record<ClaimStatus, number>;
  days: number;
  km: string;
  da: string;
  ta: string;
  total: string;
  pending: string;
  payable: string;
  reimbursed: string;
};

/** "12.3" → 123 tenths of a km (km is stored with one decimal). */
const toTenths = (km: string) => Math.round(toPaisa(km) / 10);

export function summarize(groups: readonly SummaryGroup[]): MpoMonthSummary[] {
  type Acc = { counts: Record<ClaimStatus, number>; days: number; kmT: number } & Record<
    "da" | "ta" | "total" | "pending" | "payable" | "reimbursed",
    number
  >;
  const by = new Map<string, Acc>();
  for (const g of groups) {
    const a = by.get(g.mpoId) ?? {
      counts: { SUBMITTED: 0, APPROVED: 0, REJECTED: 0, REIMBURSED: 0 },
      days: 0,
      kmT: 0,
      da: 0,
      ta: 0,
      total: 0,
      pending: 0,
      payable: 0,
      reimbursed: 0,
    };
    a.counts[g.status] += g.count;
    if (g.status !== "REJECTED") {
      const total = toPaisa(g.total);
      a.days += g.count;
      a.kmT += toTenths(g.km);
      a.da += toPaisa(g.da);
      a.ta += toPaisa(g.ta);
      a.total += total;
      if (g.status === "SUBMITTED") a.pending += total;
      if (g.status === "APPROVED") a.payable += total;
      if (g.status === "REIMBURSED") a.reimbursed += total;
    }
    by.set(g.mpoId, a);
  }
  return [...by].map(([mpoId, a]) => ({
    mpoId,
    counts: a.counts,
    days: a.days,
    km: kmText(a.kmT),
    da: fromPaisa(a.da),
    ta: fromPaisa(a.ta),
    total: fromPaisa(a.total),
    pending: fromPaisa(a.pending),
    payable: fromPaisa(a.payable),
    reimbursed: fromPaisa(a.reimbursed),
  }));
}
