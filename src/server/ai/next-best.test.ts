import { describe, expect, it } from "vitest";
import { nextBestActions, weekdayOf, type DoctorFacts, type ProductFacts } from "./next-best";

/** A Saturday. */
const TODAY = "2026-12-12";
const products: ProductFacts[] = [
  { id: "plain", name: "Alpha", isFocus: false },
  { id: "focus", name: "Beta", isFocus: true },
];
const doctor = (doctorId: string, p: Partial<DoctorFacts> = {}): DoctorFacts => ({
  doctorId,
  specialty: "Medicine",
  potential: 50,
  due: { status: "DUE", nextDueDate: "2026-12-30" },
  lastVisit: "2026-12-01",
  plannedToday: false,
  chambers: [],
  detailed: [],
  soldNearby: new Set(),
  ...p,
});
const ids = (doctors: DoctorFacts[]) =>
  nextBestActions(doctors, products, TODAY).map((a) => a.doctorId);
const productFor = (d: DoctorFacts, others: DoctorFacts[] = [], list = products) =>
  nextBestActions([d, ...others], list, TODAY).find((a) => a.doctorId === d.doctorId)!;

describe("which doctor", () => {
  it("knows the weekday of a day", () => {
    expect(weekdayOf(TODAY)).toBe("SAT");
    expect(weekdayOf("2026-12-18")).toBe("FRI");
    expect(weekdayOf("1999-12-31")).toBe("FRI");
  });

  it("leaves out doctors who need no visit today", () => {
    const open = { hours: [{ days: ["SAT" as const] }] };
    const closed = { hours: [{ days: ["SUN" as const] }] };
    expect(
      ids([
        doctor("done", { due: null }),
        doctor("justSeen", { lastVisit: "2026-12-10" }),
        doctor("seenToday", { lastVisit: TODAY }),
        doctor("closed", { chambers: [closed] }),
        doctor("oneOpen", { chambers: [closed, open] }),
        doctor("rested", { lastVisit: "2026-12-09" }),
      ]).sort(),
    ).toEqual(["oneOpen", "rested"]);
  });

  it("weighs potential against how late the visit is, and says why", () => {
    const overdue = doctor("overdue", { due: { status: "OVERDUE", nextDueDate: "2026-12-08" } });
    const strong = doctor("strong", { potential: 80 });
    const strongest = doctor("strongest", { potential: 98 });
    expect(ids([strong, overdue, strongest])).toEqual(["strongest", "overdue", "strong"]);
    const [a] = nextBestActions(
      [doctor("x", { ...overdue, potential: 90, lastVisit: null, plannedToday: true })],
      products,
      TODAY,
    );
    expect(a!.why).toEqual([
      { code: "OVERDUE", date: "2026-12-08" },
      { code: "HIGH_POTENTIAL" },
      { code: "NEVER_VISITED" },
    ]);
    expect(a!.priority).toBe(95);
  });

  it("gives five at most, in a stable order", () => {
    const many = Array.from({ length: 9 }, (_, i) => doctor(`d${i}`));
    expect(ids(many)).toEqual(["d0", "d1", "d2", "d3", "d4"]);
    expect(ids([...many].reverse())).toEqual(["d0", "d1", "d2", "d3", "d4"]);
  });
});

describe("which product", () => {
  const said = (productId: string, response: "POSITIVE" | "NEGATIVE" | null, day: string) => ({
    productId,
    response,
    day,
  });

  it("starts with the focus product", () => {
    expect(productFor(doctor("d"))).toMatchObject({
      productId: "focus",
      productWhy: ["FOCUS", "NEW"],
    });
  });

  it("follows the doctor's latest answer, not an older one", () => {
    const d = doctor("d", {
      detailed: [
        said("focus", "NEGATIVE", "2026-12-01"),
        said("plain", "POSITIVE", "2026-11-20"),
        said("focus", "POSITIVE", "2026-10-01"),
      ],
    });
    expect(productFor(d)).toMatchObject({ productId: "plain", productWhy: ["LIKED", "REMIND"] });
  });

  it("notices what sells elsewhere in the territory and what the specialty likes", () => {
    const liked = [said("plain", "POSITIVE", "2026-11-20")];
    const peers = ["p1", "p2", "p3"].map((id) =>
      doctor(id, { specialty: " medicine ", detailed: liked, soldNearby: new Set(["plain"]) }),
    );
    expect(productFor(doctor("d"), peers)).toMatchObject({
      productId: "plain",
      productWhy: ["PEERS", "NEW"],
    });
    // Another specialty's answers do not count.
    expect(productFor(doctor("d", { specialty: "Surgery" }), peers).productId).toBe("focus");
  });

  it("suggests no product rather than one the doctor refused", () => {
    const d = doctor("d", { detailed: [said("plain", "NEGATIVE", "2026-12-08")] });
    expect(productFor(d, [], [products[0]!])).toMatchObject({ productId: null, productWhy: [] });
    expect(productFor(doctor("d"), [], []).productId).toBeNull();
  });
});
