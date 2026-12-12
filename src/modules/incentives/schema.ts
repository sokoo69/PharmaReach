import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { TARGET_TYPES, type TargetType } from "@/modules/targets/schema";
import type { IncentiveCalc } from "./rules";

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid_month");
/** A percentage as a decimal string with up to 2 decimals, within [0, max]. */
const pct = (max: number) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= max, "invalid_pct");

export const incentiveRuleSchema = z
  .object({
    basis: z.enum(TARGET_TYPES),
    /** Achievement % from which the incentive is paid (e.g. 90). */
    thresholdPct: pct(500),
    /** % of the sales above the threshold amount that is paid (e.g. 2). */
    ratePct: pct(100),
  })
  .strict();
export type IncentiveRuleInput = z.input<typeof incentiveRuleSchema>;
export type IncentiveRuleInputData = z.output<typeof incentiveRuleSchema>;

export const monthQuerySchema = z.object({ month });
export const detailQuerySchema = z.object({ month, mpoId: z.string().max(40).optional() });
export const leaderboardQuerySchema = z.object({
  month,
  basis: z.enum(TARGET_TYPES),
  level: z.enum(["MPO", "AREA"]),
});
const reason = z.string().trim().min(5).max(300);
const optionalNote = z
  .string()
  .trim()
  .max(300)
  .nullish()
  .transform((v) => v || null);

/** reason is required when the month was calculated before (recalculation). */
export const calculateSchema = z
  .object({
    month,
    reason: z
      .string()
      .trim()
      .max(300)
      .nullish()
      .transform((v) => v || null),
  })
  .strict();

export const proposalSchema = incentiveRuleSchema.extend({ note: optionalNote }).strict();
export type ProposalInput = z.input<typeof proposalSchema>;
export type ProposalData = z.output<typeof proposalSchema>;

export const decisionSchema = z
  .object({ decision: z.enum(["APPROVE", "REJECT"]), note: optionalNote })
  .strict();

export const reopenSchema = z.object({ month, reason }).strict();
export const payoutSchema = z
  .object({
    month,
    paidOn: z.string().refine(isIsoDay, { message: "invalid_date" }),
    reference: z.string().trim().min(2).max(100),
  })
  .strict();
export type PayoutInput = z.input<typeof payoutSchema>;
export const freezeSchema = z.object({ month }).strict();
export const disputeSchema = z.object({ month, reason }).strict();
export const disputeDecisionSchema = z
  .object({ decision: z.enum(["RESOLVE", "REJECT"]), note: z.string().trim().min(3).max(300) })
  .strict();
export const disputeListSchema = z.object({
  month,
  status: z.enum(["OPEN", "RESOLVED", "REJECTED"]).optional(),
});

type Ref = { id: string; code: string; name: string };

export type RuleDto = {
  basis: TargetType;
  thresholdPct: string;
  ratePct: string;
  updatedAt: string;
  /** Who proposed it, and the National Sales Manager who approved it. */
  updatedBy: string;
  approvedBy: string;
  approvedAt: string;
};

export type ProposalStatus = "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";
export type ProposalDto = {
  id: string;
  basis: TargetType;
  thresholdPct: string;
  ratePct: string;
  note: string | null;
  status: ProposalStatus;
  proposedBy: { id: string; name: string };
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

export type PolicyDto = {
  active: RuleDto | null;
  pending: ProposalDto | null;
  history: ProposalDto[];
};

export type DisputeStatus = "OPEN" | "RESOLVED" | "REJECTED";
export type DisputeDto = {
  id: string;
  month: string;
  mpo: { id: string; name: string };
  amount: string;
  reason: string;
  status: DisputeStatus;
  createdAt: string;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
};

export type RunDto = {
  id: string;
  basis: TargetType;
  thresholdPct: string;
  ratePct: string;
  people: number;
  changed: number;
  total: string;
  reason: string | null;
  runBy: string;
  createdAt: string;
};

export type PeriodDto = {
  month: string;
  status: "OPEN" | "FROZEN";
  frozenBy: string | null;
  frozenAt: string | null;
  reopenedBy: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
  /** Paid out by Accounts; the month can no longer be reopened. */
  paid: { on: string; reference: string; by: string } | null;
  runs: RunDto[];
  openDisputes: number;
};

/** Target and achievement on one basis for a month. */
export type Line = { target: string; achieved: string; pct: number | null };
export type ProductLine = Line & {
  product: Ref;
  targetQty: number | null;
  achievedQty: number;
};

export type MpoAchievement = {
  mpo: { id: string; name: string };
  territory: Ref;
  area: Ref | null;
  primary: Line;
  secondary: Line;
  /** With the current rule, as of now (null without a rule). */
  estimate: string | null;
  /** Last calculated incentive for the month, if any. */
  calculated: { amount: string; calculatedAt: string } | null;
};

export type AchievementMonth = { month: string; rule: RuleDto | null; rows: MpoAchievement[] };

/** What IncentiveResult.breakdown holds; also the live view for the MPO. */
export type Breakdown = {
  month: string;
  territory: Ref;
  rule: Pick<RuleDto, "basis" | "thresholdPct" | "ratePct"> | null;
  primary: Line & { products: ProductLine[] };
  secondary: Line & { products: ProductLine[] };
  incentive: IncentiveCalc | null;
};

export type MpoDetail = {
  month: string;
  mpo: { id: string; name: string };
  periodStatus: "OPEN" | "FROZEN";
  /** Day Accounts paid this month's incentives. */
  paidOn: string | null;
  /** Latest dispute on the calculated result, if any. */
  dispute: DisputeDto | null;
  live: Breakdown | null;
  result: {
    amount: string;
    achievementPct: number | null;
    calculatedAt: string;
    calculatedBy: string;
    breakdown: Breakdown;
  } | null;
};

export type LeaderboardRow = {
  rank: number;
  id: string;
  name: string;
  /** Territory (MPO level) or area code. */
  code: string;
  /** AREA level: MPOs counted. */
  people: number;
  target: string;
  achieved: string;
  pct: number | null;
};
