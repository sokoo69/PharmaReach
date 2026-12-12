/**
 * Plan rules: what a plan allows and when a subscription counts. Pure; tested in plans.test.ts.
 */
import { z } from "zod";
import type { Permission } from "@/lib/permissions";

/**
 * Features a plan can switch on, each covering permissions. A permission that belongs to a feature
 * works only when the company's plan has that feature; every other permission is in every plan.
 */
export const PLAN_FEATURES = {
  performance: [
    "target:read",
    "target:manage",
    "sales:read",
    "sales:import",
    "incentive:read",
    "incentive:manage",
    "incentive:approve",
    "incentive:dispute",
    "incentive:payout",
  ],
  exports: ["report:export"],
  portal: ["distributor:portal"],
} as const satisfies Record<string, readonly Permission[]>;

export type PlanFeature = keyof typeof PLAN_FEATURES;
export const PLAN_FEATURE_KEYS = Object.keys(PLAN_FEATURES) as PlanFeature[];

const FEATURE_OF = new Map<string, PlanFeature>(
  PLAN_FEATURE_KEYS.flatMap((f) => PLAN_FEATURES[f].map((p) => [p, f] as const)),
);
export const featureOf = (permission: string): PlanFeature | undefined =>
  FEATURE_OF.get(permission);

/** Stored features; unknown keys (a feature removed since) are dropped. */
export const parseFeatures = (value: unknown): PlanFeature[] => {
  const list = z.array(z.string()).safeParse(value);
  return list.success ? PLAN_FEATURE_KEYS.filter((k) => list.data.includes(k)) : [];
};

export type PlanLimits = { maxUsers: number | null; maxMpos: number | null };
export type PlanRules = PlanLimits & { code: string; name: string; features: PlanFeature[] };
export type Usage = { users: number; mpos: number };

/** Days an ended paid month keeps working while the company pays the next one. */
export const GRACE_DAYS = 7;
export const TRIAL_DAYS = 14;
const DAY_MS = 86_400_000;

export const SUBSCRIPTION_STATES = ["FREE", "TRIALING", "ACTIVE", "PAST_DUE", "EXPIRED"] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

/**
 * Where a subscription stands. FREE (none) and EXPIRED fall back to the Free plan's rules; in
 * PAST_DUE the plan still works for GRACE_DAYS. Trials get no grace.
 */
export function subscriptionState(
  sub: { status: string; periodEnd: Date | null } | null,
  now: Date,
): SubscriptionState {
  if (!sub) return "FREE";
  if (sub.status === "CANCELED") return "EXPIRED";
  const end = sub.periodEnd?.getTime() ?? Infinity;
  if (now.getTime() < end) return sub.status === "TRIALING" ? "TRIALING" : "ACTIVE";
  if (sub.status !== "TRIALING" && now.getTime() < end + GRACE_DAYS * DAY_MS) return "PAST_DUE";
  return "EXPIRED";
}

/** The plan's own rules apply (else the Free plan's). */
export const planApplies = (state: SubscriptionState): boolean =>
  state === "TRIALING" || state === "ACTIVE" || state === "PAST_DUE";

/** One calendar month later, the same time; the 31st becomes the month's last day. */
export function addMonth(at: Date): Date {
  const next = new Date(at);
  next.setUTCMonth(next.getUTCMonth() + 1);
  if (next.getUTCDate() !== at.getUTCDate()) next.setUTCDate(0);
  return next;
}

export type LimitKind = "users" | "mpos";

/**
 * The limit a change breaks, if any. Only growth is refused: a company already over its limit
 * (after a downgrade) can still edit people and reduce.
 */
export function brokenLimit(plan: PlanLimits, before: Usage, after: Usage): LimitKind | null {
  if (plan.maxUsers !== null && after.users > plan.maxUsers && after.users > before.users)
    return "users";
  if (plan.maxMpos !== null && after.mpos > plan.maxMpos && after.mpos > before.mpos) return "mpos";
  return null;
}
