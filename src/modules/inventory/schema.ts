import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { listQuerySchema } from "@/lib/pagination";
import { optionalText } from "@/modules/depots/schema";
import { MAX_STOCK_QTY, STOCK_STATES, type StockState } from "./rules";

export const STOCK_ADJUST_REASONS = ["DAMAGED", "EXPIRED", "COUNT_CORRECTION", "OTHER"] as const;
export type StockAdjustReason = (typeof STOCK_ADJUST_REASONS)[number];

export const receiveInputSchema = z.object({
  depotId: z.string().min(1).max(40),
  productId: z.string().min(1).max(40),
  batchNo: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((v) => v.toUpperCase()),
  expiry: z.string().refine(isIsoDay, { message: "invalid_date" }),
  qty: z.number().int().min(1).max(MAX_STOCK_QTY),
  reference: optionalText(60),
  note: optionalText(300),
});
export type ReceiveInput = z.input<typeof receiveInputSchema>;
export type ReceiveData = z.output<typeof receiveInputSchema>;

export const adjustInputSchema = z
  .object({
    delta: z.number().int().min(-MAX_STOCK_QTY).max(MAX_STOCK_QTY),
    reason: z.enum(STOCK_ADJUST_REASONS),
    note: optionalText(300),
  })
  .refine((v) => v.delta !== 0, { message: "zero_delta", path: ["delta"] })
  // "Other" needs an explanation.
  .refine((v) => v.reason !== "OTHER" || Boolean(v.note), {
    message: "note_required",
    path: ["note"],
  });
export type AdjustInput = z.input<typeof adjustInputSchema>;
export type AdjustData = z.output<typeof adjustInputSchema>;

export const stockListQuerySchema = listQuerySchema.extend({
  depotId: z.string().max(40).optional(),
  productId: z.string().max(40).optional(),
  state: z.enum(STOCK_STATES).optional(),
  /** Default true: hide empty lines unless asking for out_of_stock. */
  inStockOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v !== "false"),
});
export type StockListQuery = z.output<typeof stockListQuerySchema>;

export type StockItemDto = {
  id: string;
  depot: { id: string; code: string; name: string };
  product: { id: string; code: string; name: string };
  batchNo: string;
  expiry: string;
  qty: number;
  state: StockState;
  updatedAt: string;
};

export type StockMovementDto = {
  id: string;
  type: "RECEIVE" | "ADJUST" | "DISPATCH" | "RETURN";
  qty: number;
  reason: StockAdjustReason | null;
  reference: string | null;
  note: string | null;
  by: string;
  at: string;
};

export type InventoryOptions = {
  depots: { id: string; code: string; name: string }[];
  products: { id: string; code: string; name: string }[];
};
