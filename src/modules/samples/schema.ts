import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { monthSchema } from "@/modules/tour-plans/schema";

export const MAX_BATCH_QTY = 1_000_000;

export const batchInputSchema = z.object({
  productId: z.string().min(1).max(40),
  batchNo: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((v) => v.toUpperCase()),
  expiry: z.string().refine(isIsoDay, { message: "invalid_date" }),
  qtyReceived: z.number().int().min(1).max(MAX_BATCH_QTY),
});
export type BatchInput = z.input<typeof batchInputSchema>;

/** Only expiry and received quantity can change (received never below what already went out). */
export const batchUpdateSchema = batchInputSchema.pick({ expiry: true, qtyReceived: true });
export type BatchUpdateInput = z.input<typeof batchUpdateSchema>;

export const allocationInputSchema = z.object({
  month: monthSchema,
  mpoId: z.string().min(1).max(40),
  batchId: z.string().min(1).max(40),
  qty: z.number().int().min(1).max(MAX_BATCH_QTY),
  note: z.string().trim().max(200).nullish(),
});
export type AllocationInput = z.input<typeof allocationInputSchema>;

export type BatchDto = {
  id: string;
  product: { id: string; code: string; name: string };
  batchNo: string;
  /** "YYYY-MM-DD". */
  expiry: string;
  qtyReceived: number;
  /** Out with MPOs: allocated minus returned. */
  qtyOut: number;
  qtyAvailable: number;
  expired: boolean;
  /** Expires within 60 days. */
  nearExpiry: boolean;
};

export type AllocationRow = {
  id: string;
  createdAt: string;
  month: string;
  mpo: { id: string; name: string };
  product: { id: string; code: string; name: string };
  batch: { id: string; batchNo: string; expiry: string };
  qty: number;
  note: string | null;
  by: string;
};

export type StockLine = {
  batch: { id: string; batchNo: string; expiry: string; expired: boolean; nearExpiry: boolean };
  product: { id: string; code: string; name: string };
  qty: number;
};

export type MpoStock = {
  mpo: { id: string; name: string };
  lines: StockLine[];
  /** This month's allocation per product. */
  month: string;
  allocated: { product: { id: string; code: string; name: string }; qty: number }[];
};
