import { z } from "zod";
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
export const calculateSchema = z.object({ month }).strict();

type Ref = { id: string; code: string; name: string };

export type RuleDto = {
  basis: TargetType;
  thresholdPct: string;
  ratePct: string;
  updatedAt: string;
  updatedBy: string;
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
