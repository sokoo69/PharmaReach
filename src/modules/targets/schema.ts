import { z } from "zod";
import { amountSchema } from "@/lib/money";
import { listQuerySchema } from "@/lib/pagination";
import { EVEN_WEIGHTS, MAX_WEIGHT, type MonthSplit } from "./rules";

export const TARGET_TYPES = ["PRIMARY", "SECONDARY"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

const year = z.coerce.number().int().min(2000).max(2100);
const weight = z
  .number()
  .min(0)
  .max(MAX_WEIGHT)
  .refine((w) => Math.round(w * 100) === Math.round(w * 100 * 1e6) / 1e6, "max_2_decimals");
const weights = z
  .array(weight)
  .length(12)
  .refine((w) => w.some((x) => x > 0), "weights_zero")
  .default([...EVEN_WEIGHTS]);
const annualQty = z
  .number()
  .int()
  .min(0)
  .max(1_000_000_000)
  .nullish()
  .transform((v) => v ?? null);

/** Annual target; the 12 months come from the weights (rules.splitTarget). */
export const targetCreateSchema = z
  .object({
    type: z.enum(TARGET_TYPES),
    year,
    territoryId: z.string().min(1).max(40),
    /** Empty = all products (value target only). */
    productId: z
      .string()
      .max(40)
      .nullish()
      .transform((v) => v || null),
    annualValue: amountSchema,
    annualQty,
    weights,
  })
  .strict()
  .refine((d) => d.annualQty === null || d.productId !== null, {
    path: ["annualQty"],
    message: "qty_needs_product",
  });
export type TargetCreateInput = z.input<typeof targetCreateSchema>;
export type TargetCreateData = z.output<typeof targetCreateSchema>;

/** Type, year, territory and product identify a target and do not change; figures do. */
export const targetUpdateSchema = z
  .object({ annualValue: amountSchema, annualQty, weights })
  .strict();
export type TargetUpdateInput = z.input<typeof targetUpdateSchema>;
export type TargetUpdateData = z.output<typeof targetUpdateSchema>;

export const targetListQuerySchema = listQuerySchema.extend({
  year,
  type: z.enum(TARGET_TYPES),
  /** Achievement period: a month 1..12, or the whole year when absent. */
  month: z.coerce.number().int().min(1).max(12).optional(),
  territoryId: z.string().max(40).optional(),
  productId: z.string().max(40).optional(),
});
export type TargetListQuery = z.output<typeof targetListQuerySchema>;

export const salesListQuerySchema = listQuerySchema.extend({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid_month")
    .optional(),
  territoryId: z.string().max(40).optional(),
  distributorId: z.string().max(40).optional(),
  productId: z.string().max(40).optional(),
});
export type SalesListQuery = z.output<typeof salesListQuerySchema>;

type Ref = { id: string; code: string; name: string };

export type TargetDto = {
  id: string;
  type: TargetType;
  year: number;
  territory: Ref;
  product: Ref | null;
  annualValue: string;
  annualQty: number | null;
  weights: number[];
  even: boolean;
  months: MonthSplit[];
  /** Target and achievement for the requested period (month or year). */
  period: {
    value: string;
    qty: number | null;
    achievedValue: string;
    achievedQty: number | null;
    pct: number | null;
  };
};

export type TargetOptions = { territories: Ref[]; products: Ref[]; distributors: Ref[] };

export type SaleDto = {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  distributor: Ref;
  territory: Ref;
  product: Ref;
  qty: number;
  value: string;
  createdAt: string;
};
