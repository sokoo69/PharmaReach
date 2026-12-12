/**
 * Prescription potential of a doctor, 0-100. Rules only, no LLM; pure and unit-tested.
 *
 * Nobody tells us what a doctor prescribes, so this is an estimate from what the company records:
 * the doctor's class, what pharmacies near the chambers order, how the doctor answered when products
 * were presented, and how regularly the doctor could be visited. Points per part: FACTOR_MAX.
 */
import { FACTOR_MAX, type PotentialFactors } from "@/modules/ai/schema";
import type { DoctorClass } from "@/modules/doctors/schema";

/** Visits, answers and orders of the last this many days count. */
export const WINDOW_DAYS = 90;
/** A pharmacy within this distance of a chamber counts as the doctor's. */
export const NEARBY_M = 1000;

export type PotentialInput = {
  doctorId: string;
  doctorClass: DoctorClass;
  /** Order value of nearby pharmacies, in paisa. */
  nearbyPaisa: bigint;
  responses: { positive: number; neutral: number; negative: number };
  /** Valid visits in the window. */
  visits: number;
};
export type Potential = { doctorId: string; score: number; factors: PotentialFactors };

const CLASS_POINTS: Record<DoctorClass, number> = { A: FACTOR_MAX.class, B: 22, C: 10 };
const ZERO = BigInt(0);

/** Scores one territory's doctors; orders are compared within it. */
export function scorePotentials(
  doctors: readonly PotentialInput[],
  visitsPerMonth: Record<DoctorClass, number>,
): Potential[] {
  const selling = doctors.map((d) => d.nearbyPaisa).filter((v) => v > ZERO);
  return doctors.map((d) => {
    // A rank, so that one very large pharmacy does not flatten everyone else.
    const ahead =
      d.nearbyPaisa > ZERO
        ? Math.round((selling.filter((v) => v <= d.nearbyPaisa).length / selling.length) * 100)
        : null;
    const { positive, neutral, negative } = d.responses;
    // Starts from the middle: one answer moves it a little, many answers decide it.
    const liking = (positive + neutral / 2 + 1) / (positive + neutral + negative + 2);
    const expected = Math.max(1, visitsPerMonth[d.doctorClass]) * (WINDOW_DAYS / 30);
    const factors: PotentialFactors = {
      class: { points: CLASS_POINTS[d.doctorClass], value: d.doctorClass },
      orders: { points: Math.round(((ahead ?? 0) / 100) * FACTOR_MAX.orders), ahead },
      response: { points: Math.round(liking * FACTOR_MAX.response), ...d.responses },
      access: {
        points: Math.round(Math.min(1, d.visits / expected) * FACTOR_MAX.access),
        visits: d.visits,
        expected,
      },
    };
    const score =
      factors.class.points +
      factors.orders.points +
      factors.response.points +
      factors.access.points;
    return { doctorId: d.doctorId, score, factors };
  });
}
