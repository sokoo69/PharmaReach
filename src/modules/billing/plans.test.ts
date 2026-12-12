import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import {
  addMonth,
  brokenLimit,
  featureOf,
  parseFeatures,
  PLAN_FEATURES,
  subscriptionState,
} from "./plans";

const now = new Date("2026-12-12T06:00:00Z");
const at = (days: number) => new Date(now.getTime() + days * 86_400_000);

describe("plan rules", () => {
  it("maps permissions to features and leaves the core in every plan", () => {
    for (const p of Object.values(PLAN_FEATURES).flat()) expect(PERMISSIONS).toContain(p);
    expect(featureOf("incentive:read")).toBe("performance");
    expect(featureOf("dcr:create")).toBeUndefined();
    expect(featureOf("billing:manage")).toBeUndefined();
  });

  it("drops unknown or broken feature lists", () => {
    expect(parseFeatures(["exports", "gone"])).toEqual(["exports"]);
    expect(parseFeatures(null)).toEqual([]);
    expect(parseFeatures({ a: 1 })).toEqual([]);
  });

  it("knows trial, active, grace and expired", () => {
    const state = (status: string, periodEnd: Date | null) =>
      subscriptionState({ status, periodEnd }, now);
    expect(subscriptionState(null, now)).toBe("FREE");
    expect(state("ACTIVE", null)).toBe("ACTIVE");
    expect(state("ACTIVE", at(1))).toBe("ACTIVE");
    expect(state("ACTIVE", at(-6))).toBe("PAST_DUE");
    expect(state("ACTIVE", at(-8))).toBe("EXPIRED");
    expect(state("TRIALING", at(1))).toBe("TRIALING");
    expect(state("TRIALING", at(-1))).toBe("EXPIRED");
    expect(state("CANCELED", at(5))).toBe("EXPIRED");
  });

  it("adds a calendar month", () => {
    const next = (iso: string) => addMonth(new Date(iso)).toISOString().slice(0, 10);
    expect(next("2026-12-12T06:00:00Z")).toBe("2027-01-12");
    expect(next("2027-01-31T06:00:00Z")).toBe("2027-02-28");
    expect(next("2027-03-31T06:00:00Z")).toBe("2027-04-30");
  });

  it("refuses only growth over a limit", () => {
    const plan = { maxUsers: 10, maxMpos: 5 };
    expect(brokenLimit(plan, { users: 9, mpos: 4 }, { users: 10, mpos: 5 })).toBeNull();
    expect(brokenLimit(plan, { users: 10, mpos: 4 }, { users: 11, mpos: 4 })).toBe("users");
    expect(brokenLimit(plan, { users: 10, mpos: 5 }, { users: 10, mpos: 6 })).toBe("mpos");
    // Already over after a downgrade: edits and reductions still work.
    expect(brokenLimit(plan, { users: 20, mpos: 9 }, { users: 20, mpos: 8 })).toBeNull();
    expect(
      brokenLimit(
        { maxUsers: null, maxMpos: null },
        { users: 1, mpos: 1 },
        { users: 999, mpos: 999 },
      ),
    ).toBeNull();
  });
});
