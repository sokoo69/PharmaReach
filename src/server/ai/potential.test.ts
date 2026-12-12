import { describe, expect, it } from "vitest";
import { scorePotentials, type PotentialInput } from "./potential";

const perMonth = { A: 4, B: 2, C: 1 };
const doctor = (doctorId: string, p: Partial<PotentialInput> = {}): PotentialInput => ({
  doctorId,
  doctorClass: "B",
  nearbyPaisa: BigInt(0),
  responses: { positive: 0, neutral: 0, negative: 0 },
  visits: 0,
  ...p,
});
const one = (p: Partial<PotentialInput>) => scorePotentials([doctor("d", p)], perMonth)[0]!;

describe("scorePotentials", () => {
  it("gives 100 to the best possible doctor, and the parts add up to the score", () => {
    const best = one({
      doctorClass: "A",
      nearbyPaisa: BigInt(500_000),
      responses: { positive: 200, neutral: 0, negative: 0 },
      visits: 12,
    });
    expect(best.score).toBe(100);
    for (const p of scorePotentials([doctor("a", { visits: 3 }), doctor("b")], perMonth)) {
      const f = p.factors;
      expect(f.class.points + f.orders.points + f.response.points + f.access.points).toBe(p.score);
    }
  });

  it("ranks orders within the territory, so one huge pharmacy does not flatten the rest", () => {
    const [none, small, big, huge] = scorePotentials(
      [0, 1_000, 2_000, 900_000_000].map((v, i) => doctor(`d${i}`, { nearbyPaisa: BigInt(v) })),
      perMonth,
    ).map((p) => p.factors.orders);
    expect(none).toEqual({ points: 0, ahead: null });
    expect(small).toEqual({ points: 10, ahead: 33 });
    expect(big).toEqual({ points: 20, ahead: 67 });
    expect(huge).toEqual({ points: 30, ahead: 100 });
  });

  it("starts responses at half and lets more answers weigh more", () => {
    const points = (positive: number, negative: number) =>
      one({ responses: { positive, neutral: 0, negative } }).factors.response.points;
    expect(points(0, 0)).toBe(10);
    expect(points(1, 0)).toBeLessThan(points(8, 0));
    expect(points(0, 1)).toBeGreaterThan(points(0, 8));
  });

  it("caps visits at what the class expects, also for a class without visits", () => {
    expect(one({ visits: 6 }).factors.access).toEqual({ points: 15, visits: 6, expected: 6 });
    expect(one({ visits: 60 }).factors.access.points).toBe(15);
    const zero = scorePotentials([doctor("d", { visits: 1 })], { A: 0, B: 0, C: 0 })[0]!;
    expect(zero.factors.access).toEqual({ points: 5, visits: 1, expected: 3 });
  });
});
