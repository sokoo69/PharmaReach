import { z } from "zod";
import type { ErrorSummary } from "@/lib/error-log";
import { isIsoDay } from "@/lib/dates";
import { priceSchema } from "@/modules/products/schema";
import {
  PLAN_FEATURE_KEYS,
  type PlanFeature,
  type PlanLimits,
  type SubscriptionState,
  type Usage,
} from "@/modules/billing/plans";
import type { InvoiceStatus } from "@/modules/billing/schema";

const limit = z.number().int().min(1).max(1_000_000).nullable();

export const planInputSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    /** "0" is allowed for the Free plan only (checked in the service). */
    priceMonthly: z.union([z.literal("0"), priceSchema]),
    maxUsers: limit,
    maxMpos: limit,
    features: z.array(z.enum(PLAN_FEATURE_KEYS as [PlanFeature, ...PlanFeature[]])).max(50),
    isActive: z.boolean(),
  })
  .strict();
export const planCreateSchema = planInputSchema.extend({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,29}$/, { message: "code_format" }),
});
export type PlanInput = z.input<typeof planInputSchema>;
export type PlanCreateInput = z.input<typeof planCreateSchema>;

export type PlanAdminDto = PlanLimits & {
  id: string;
  code: string;
  name: string;
  priceMonthly: string;
  features: PlanFeature[];
  isActive: boolean;
  /** Companies with this plan as their open subscription. */
  companies: number;
};

export const tenantPlanSchema = z
  .object({
    planId: z.string().min(1).max(40),
    /** Last day it works (Dhaka); null = no end date. */
    until: z.string().refine(isIsoDay, { message: "invalid_date" }).nullable(),
    note: z.string().trim().min(5).max(300),
  })
  .strict();
export type TenantPlanInput = z.input<typeof tenantPlanSchema>;

export const refundSchema = z.object({ note: z.string().trim().min(3).max(300) }).strict();

export type TenantUsage = {
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: "ACTIVE" | "SUSPENDED";
    createdAt: string;
  };
  plan: {
    state: SubscriptionState;
    subscribed: { name: string; periodEnd: string | null } | null;
    rules: PlanLimits & { name: string };
  };
  usage: Usage;
  data: { doctors: number; pharmacies: number; products: number };
  /** The last 30 days. */
  recent: { visits: number; orders: number; activeMpos: number };
  /** Last change anyone made. */
  lastActivityAt: string | null;
  invoices: {
    id: string;
    number: string;
    planName: string;
    amount: string;
    status: InvoiceStatus;
    createdAt: string;
  }[];
  supportViews: { id: string; admin: string; reason: string; startedAt: string }[];
};

export type RevenueSummary = {
  /** Newest first, months without payments included. */
  months: { month: string; total: string; payments: number }[];
  total12: string;
  /** Monthly price of every plan being paid for now. */
  recurring: string;
  states: Record<SubscriptionState, number>;
  plans: { name: string; companies: number; paying: number; recurring: string }[];
  refunds: {
    id: string;
    tenant: string;
    invoice: string;
    amount: string;
    provider: string;
    reference: string;
    at: string;
  }[];
};

export type QueueHealth = {
  name: string;
  /** null = could not be read. */
  counts: {
    waiting: number;
    active: number;
    delayed: number;
    failed: number;
    completed: number;
  } | null;
  workers: number;
};
export type SystemHealth = {
  checkedAt: string;
  database: { ok: boolean; ms: number };
  redis: { ok: boolean; ms: number };
  queues: QueueHealth[];
  failedJobs: { queue: string; name: string; reason: string; at: string }[];
  /** null while Redis is down. */
  errors: ErrorSummary | null;
  /** Work that failed for good in the last 24 hours. */
  failed24h: { messages: number; imports: number; exports: number };
};
