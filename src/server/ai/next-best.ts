/**
 * Next best action: which doctor to see today and which product to present. Rules only, no LLM;
 * pure and unit-tested. Days are Dhaka calendar days "YYYY-MM-DD".
 */
import type { Action, DoctorReason, ProductReason } from "@/modules/ai/schema";
import { WEEKDAYS, type Weekday } from "@/modules/doctors/schema";
import type { VisitPlanRow } from "@/modules/visit-plan/schema";

export const MAX_ACTIONS = 5;
/** A doctor seen this recently is left alone. */
export const REST_DAYS = 3;
const SOON_DAYS = 3;
const LONG_GAP_DAYS = 21;
export const HIGH_POTENTIAL = 70;

export type DoctorFacts = {
  doctorId: string;
  specialty: string;
  potential: number;
  /** Still owed a visit this month (src/modules/visit-plan/plan.ts); null = all visits done. */
  due: Pick<VisitPlanRow, "status" | "nextDueDate"> | null;
  /** Last check-in by anyone in the window. */
  lastVisit: string | null;
  plannedToday: boolean;
  /** Visiting hours of every chamber; a chamber without hours is taken as always open. */
  chambers: { hours: { days: Weekday[] }[] }[];
  /** Products presented in the window, newest first. */
  detailed: { productId: string; day: string; response: Response | null }[];
  /** Products nearby pharmacies ordered in the window. */
  soldNearby: ReadonlySet<string>;
};
type Response = "POSITIVE" | "NEUTRAL" | "NEGATIVE";
export type ProductFacts = { id: string; name: string; isFocus: boolean };

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
/** 1 Jan 2000 was a Saturday, the first of WEEKDAYS. */
export const weekdayOf = (day: string): Weekday =>
  WEEKDAYS[((daysBetween("2000-01-01", day) % 7) + 7) % 7]!;

export const openOn = (hours: { days: Weekday[] }[], weekday: Weekday): boolean =>
  !hours.length || hours.some((h) => h.days.includes(weekday));

type Weighed<T> = { points: number; reason: T };
const strongest = <T>(list: Weighed<T>[], max: number): T[] =>
  list
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, max)
    .map((r) => r.reason);

/** Priority (0-100) of seeing this doctor today; null = not today. */
function weighDoctor(d: DoctorFacts, today: string) {
  const rested = d.lastVisit === null ? null : daysBetween(d.lastVisit, today);
  if (!d.due || (rested !== null && rested < REST_DAYS)) return null;
  if (d.chambers.length && !d.chambers.some((c) => openOn(c.hours, weekdayOf(today)))) return null;

  const date = d.due.nextDueDate;
  const soon = daysBetween(today, date) <= SOON_DAYS;
  const reasons: Weighed<DoctorReason>[] = [
    { points: d.potential >= HIGH_POTENTIAL ? 25 : 0, reason: { code: "HIGH_POTENTIAL" } },
    { points: d.plannedToday ? 5 : 0, reason: { code: "PLANNED_TODAY" } },
  ];
  if (d.due.status === "OVERDUE") reasons.push({ points: 30, reason: { code: "OVERDUE", date } });
  else if (soon) reasons.push({ points: 20, reason: { code: "DUE_SOON", date } });
  if (rested === null) reasons.push({ points: 15, reason: { code: "NEVER_VISITED" } });
  else if (rested >= LONG_GAP_DAYS)
    reasons.push({ points: 14, reason: { code: "LONG_GAP", days: rested } });

  const timing = d.due.status === "OVERDUE" ? 30 : soon ? 20 : 8;
  const gap = rested === null ? 15 : Math.min(15, rested / 2);
  const priority = Math.round(d.potential / 2 + timing + gap + (d.plannedToday ? 5 : 0));
  return { priority, why: strongest(reasons, 3) };
}

/** How doctors of one specialty answered, per product. */
type Peers = ReadonlyMap<string, { doctorId: string; response: Response }[]>;

function pickProduct(
  d: DoctorFacts,
  products: readonly ProductFacts[],
  peers: Peers,
  soldAnywhere: ReadonlySet<string>,
  today: string,
): { productId: string | null; productWhy: ProductReason[] } {
  let best: { id: string; name: string; total: number; why: ProductReason[] } | null = null;
  for (const p of products) {
    const past = d.detailed.filter((x) => x.productId === p.id);
    const answer = past.find((x) => x.response)?.response;
    const since = past[0] ? daysBetween(past[0].day, today) : null;
    const others = (peers.get(p.id) ?? []).filter((x) => x.doctorId !== d.doctorId);
    const liked = others.length
      ? others.filter((x) => x.response === "POSITIVE").length / others.length
      : 0;

    const parts: Weighed<ProductReason>[] = [
      { points: p.isFocus ? 30 : 0, reason: "FOCUS" },
      { points: answer === "POSITIVE" ? 25 : 0, reason: "LIKED" },
      { points: others.length >= 3 && liked >= 0.6 ? 20 : 0, reason: "PEERS" },
      { points: since === null ? 15 : 0, reason: "NEW" },
      // Sells elsewhere in the territory, but not around this doctor.
      { points: soldAnywhere.has(p.id) && !d.soldNearby.has(p.id) ? 15 : 0, reason: "SALES_GAP" },
      { points: since !== null && since >= 14 ? 10 : 0, reason: "REMIND" },
    ];
    let total = parts.reduce((s, x) => s + x.points, 0);
    if (answer === "NEUTRAL") total += 10;
    if (answer === "NEGATIVE") total -= 40;
    if (since !== null && since < 7) total -= 15;
    if (others.length >= 3 && liked <= 0.2) total -= 20;

    if (
      total > 0 &&
      (!best || total > best.total || (total === best.total && p.name.localeCompare(best.name) < 0))
    )
      best = { id: p.id, name: p.name, total, why: strongest(parts, 2) };
  }
  return { productId: best?.id ?? null, productWhy: best?.why ?? [] };
}

/** The best doctors to see today, best first, each with a product. */
export function nextBestActions(
  doctors: readonly DoctorFacts[],
  products: readonly ProductFacts[],
  today: string,
): Action[] {
  const chosen = doctors
    .flatMap((d) => {
      const w = weighDoctor(d, today);
      return w ? [{ d, ...w }] : [];
    })
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        b.d.potential - a.d.potential ||
        a.d.doctorId.localeCompare(b.d.doctorId),
    )
    .slice(0, MAX_ACTIONS);

  const peersOf = new Map<string, Map<string, { doctorId: string; response: Response }[]>>();
  const soldAnywhere = new Set(doctors.flatMap((d) => [...d.soldNearby]));
  for (const d of doctors) {
    const key = d.specialty.trim().toLowerCase();
    const bySpecialty = peersOf.get(key) ?? new Map();
    peersOf.set(key, bySpecialty);
    for (const x of d.detailed)
      if (x.response)
        bySpecialty.set(x.productId, [
          ...(bySpecialty.get(x.productId) ?? []),
          { doctorId: d.doctorId, response: x.response },
        ]);
  }
  return chosen.map(({ d, priority, why }) => ({
    doctorId: d.doctorId,
    priority,
    why,
    ...pickProduct(
      d,
      products,
      peersOf.get(d.specialty.trim().toLowerCase()) ?? new Map(),
      soldAnywhere,
      today,
    ),
  }));
}
