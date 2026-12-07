import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { listQuerySchema } from "@/lib/pagination";
import { optionalText } from "@/modules/depots/schema";
import { MAX_LINE_QTY } from "@/modules/orders/rules";
import { MAX_RETURN_LINES, RETURN_CONDITIONS, type ReturnCondition } from "./rules";

export const RETURN_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const returnInputSchema = z.object({
  pharmacyId: z.string().min(1).max(40),
  /** The order the goods came from (its prices are credited); must be delivered. */
  orderId: z
    .string()
    .max(40)
    .nullish()
    .transform((v) => v || null),
  note: optionalText(300),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1).max(40),
        batchNo: z
          .string()
          .trim()
          .min(1)
          .max(40)
          .transform((v) => v.toUpperCase()),
        expiry: z.string().refine(isIsoDay, { message: "invalid_date" }),
        qty: z.number().int().min(1).max(MAX_LINE_QTY),
        condition: z.enum(RETURN_CONDITIONS),
      }),
    )
    .min(1)
    .max(MAX_RETURN_LINES),
});
export type ReturnInput = z.input<typeof returnInputSchema>;
export type ReturnData = z.output<typeof returnInputSchema>;

export const returnListQuerySchema = listQuerySchema.extend({
  status: z.enum(RETURN_STATUSES).optional(),
  pharmacyId: z.string().max(40).optional(),
});
export type ReturnListQuery = z.output<typeof returnListQuerySchema>;

export const approveReturnSchema = z.object({ note: optionalText(300) });
export const rejectReturnSchema = z.object({ reason: z.string().trim().min(3).max(300) });

export type ReturnDto = {
  id: string;
  claimNo: string;
  status: ReturnStatus;
  pharmacy: { id: string; name: string; address: string };
  depot: { id: string; code: string; name: string };
  order: { id: string; orderNo: string } | null;
  /** Decimal string: credited to the due on approval. */
  amount: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: {
    productId: string;
    code: string;
    name: string;
    batchNo: string;
    expiry: string;
    qty: number;
    condition: ReturnCondition;
    unitPrice: string;
    lineTotal: string;
  }[];
};
