import { z } from "zod";
import { DOCTOR_CLASSES, type DoctorClass } from "@/modules/doctors/schema";

/** Points per part; a doctor's four parts add up to the score (0-100). */
export const FACTOR_MAX = { class: 35, orders: 30, response: 20, access: 15 } as const;
export type FactorKey = keyof typeof FACTOR_MAX;
export const FACTOR_KEYS = Object.keys(FACTOR_MAX) as FactorKey[];

const count = z.number().int().nonnegative();

/** What the score was built from; stored as DoctorPotential.factors. */
export const factorsSchema = z.object({
  class: z.object({ points: count, value: z.enum(DOCTOR_CLASSES) }),
  /**
   * Orders of pharmacies near the chambers. ahead = % of the territory's doctors (those with any
   * such orders) whose nearby orders are not larger; null = no orders nearby.
   */
  orders: z.object({ points: count, ahead: count.max(100).nullable() }),
  response: z.object({ points: count, positive: count, neutral: count, negative: count }),
  access: z.object({ points: count, visits: count, expected: count }),
});
export type PotentialFactors = z.output<typeof factorsSchema>;

const day = z.string();
/** Why this doctor today. Texts: ai.why.<code>. */
export const doctorReasonSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("OVERDUE"), date: day }),
  z.object({ code: z.literal("DUE_SOON"), date: day }),
  z.object({ code: z.literal("NEVER_VISITED") }),
  z.object({ code: z.literal("LONG_GAP"), days: count }),
  z.object({ code: z.literal("HIGH_POTENTIAL") }),
  z.object({ code: z.literal("PLANNED_TODAY") }),
]);
export type DoctorReason = z.output<typeof doctorReasonSchema>;

/** Why this product. Texts: ai.productWhy.<code>. */
export const PRODUCT_REASONS = ["FOCUS", "LIKED", "NEW", "SALES_GAP", "PEERS", "REMIND"] as const;
export type ProductReason = (typeof PRODUCT_REASONS)[number];

/** Stored in NextBestAction.actions. */
export const actionSchema = z.object({
  doctorId: z.string(),
  productId: z.string().nullable(),
  priority: count,
  why: z.array(doctorReasonSchema),
  productWhy: z.array(z.enum(PRODUCT_REASONS)),
});
export type Action = z.output<typeof actionSchema>;

export const explanationSchema = z.object({ bn: z.string(), en: z.string() });
export type Explanation = z.output<typeof explanationSchema>;

export type PotentialDto = {
  doctorId: string;
  name: string;
  specialty: string;
  doctorClass: DoctorClass;
  score: number;
  factors: PotentialFactors;
  /** Written by the LLM; null until there is one. */
  explanation: Explanation | null;
};

export type NextBestDto = {
  /** The MPO's territory today; null when not assigned (nothing to suggest). */
  territory: { id: string; code: string; name: string } | null;
  day: string;
  actions: (PotentialDto & {
    product: { id: string; name: string } | null;
    why: DoctorReason[];
    productWhy: ProductReason[];
  })[];
  /** Highest scores in the territory. */
  top: PotentialDto[];
  /** Explanations are being written: ask again shortly. */
  explaining: boolean;
};
