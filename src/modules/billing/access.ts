/**
 * The company's plan where it matters: which permissions work, and how many people fit.
 */
import type { Prisma } from "@/generated/prisma/client";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { getTenantId, runWithTenant } from "@/lib/tenant-context";
import {
  brokenLimit,
  featureOf,
  parseFeatures,
  planApplies,
  subscriptionState,
  type PlanRules,
  type SubscriptionState,
  type Usage,
} from "./plans";

type Client = Pick<Db, "plan" | "subscription" | "user">;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

const FREE_CODE = "FREE";
/** Used only if the Free plan row is missing. */
const FREE_FALLBACK: PlanRules = {
  code: FREE_CODE,
  name: "Free",
  maxUsers: 10,
  maxMpos: 5,
  features: [],
};

const planSelect = {
  code: true,
  name: true,
  maxUsers: true,
  maxMpos: true,
  features: true,
} as const;

export type CurrentPlan = {
  state: SubscriptionState;
  /** What was bought (or tried); null = nothing. */
  subscribed: { code: string; name: string; periodEnd: Date | null; trial: boolean } | null;
  /** The rules in force now: the subscribed plan's, or Free. */
  rules: PlanRules;
};

/** The company's open subscription and the rules in force. Needs a tenant context. */
export async function currentPlan(client: Client = db): Promise<CurrentPlan> {
  const sub = await client.subscription.findFirst({
    where: { endDate: null },
    select: { status: true, periodEnd: true, plan: { select: planSelect } },
  });
  const state = subscriptionState(sub, new Date());
  const subscribed = sub && {
    code: sub.plan.code,
    name: sub.plan.name,
    periodEnd: sub.periodEnd,
    trial: sub.status === "TRIALING",
  };
  if (sub && planApplies(state)) {
    return {
      state,
      subscribed,
      rules: { ...sub.plan, features: parseFeatures(sub.plan.features) },
    };
  }
  const free = await client.plan.findUnique({ where: { code: FREE_CODE }, select: planSelect });
  return {
    state,
    subscribed,
    rules: free ? { ...free, features: parseFeatures(free.features) } : FREE_FALLBACK,
  };
}

/** Throws PLAN_FEATURE when one of the permissions belongs to a feature the plan lacks. */
export async function assertPlanAllows(permissions: readonly string[]): Promise<void> {
  const needed = [...new Set(permissions.map(featureOf).filter((f) => f !== undefined))];
  if (!needed.length) return;
  const { rules } = await currentPlan();
  const missing = needed.find((f) => !rules.features.includes(f));
  if (missing) {
    throw new AppError("PLAN_FEATURE", "Not included in the company's plan", {
      reason: "plan_feature",
      feature: missing,
    });
  }
}

/**
 * Permissions that work on the company's plan, for showing menus and pages. The distributor portal
 * stays listed: distributors have no other screen, and its API explains the missing feature.
 */
export async function permissionsInPlan(
  tenantId: string,
  permissions: readonly string[],
): Promise<string[]> {
  if (!permissions.some(featureOf)) return [...permissions];
  const { rules } = await runWithTenant(tenantId, () => currentPlan());
  return permissions.filter((p) => {
    const f = featureOf(p);
    return !f || f === "portal" || rules.features.includes(f);
  });
}

/** Users who count against the plan. */
export const countedUsers = {
  deletedAt: null,
  status: { not: "DISABLED" },
} as const satisfies Prisma.UserWhereInput;

/** Of those, the MPOs. */
export const countedMpos = {
  ...countedUsers,
  userRoles: {
    some: {
      role: {
        deletedAt: null,
        OR: [
          { key: "MPO" },
          { isSystem: false, permissions: { some: { permission: PERMS.dcr.create } } },
        ],
      },
    },
  },
} satisfies Prisma.UserWhereInput;

/** Everyone not disabled; MPOs hold the MPO role or a custom role that records visits. */
export async function usage(client: Client = db): Promise<Usage> {
  const [users, mpos] = await Promise.all([
    client.user.count({ where: countedUsers }),
    client.user.count({ where: countedMpos }),
  ]);
  return { users, mpos };
}

/**
 * Runs a change to people or roles and refuses it (rolling back) when it pushes the company over
 * its plan. The tenant row is locked first, so two users created at once cannot both take the last
 * seat. NO KEY UPDATE: other writes of the company are not blocked.
 */
export async function withinPlan<T>(tx: Tx, change: () => Promise<T>): Promise<T> {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${getTenantId()} FOR NO KEY UPDATE`;
  const { rules } = await currentPlan(tx);
  if (rules.maxUsers === null && rules.maxMpos === null) return change();
  const before = await usage(tx);
  const result = await change();
  const broken = brokenLimit(rules, before, await usage(tx));
  if (broken) {
    throw new AppError(
      broken === "users" ? "PLAN_USERS" : "PLAN_MPOS",
      `The ${rules.name} plan allows no more ${broken}`,
      { reason: `plan_${broken}`, limit: broken === "users" ? rules.maxUsers : rules.maxMpos },
    );
  }
  return result;
}
