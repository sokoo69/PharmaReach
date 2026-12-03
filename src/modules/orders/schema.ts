import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";
import { optionalText } from "@/modules/depots/schema";
import { MAX_LINE_QTY, MAX_ORDER_LINES } from "./rules";

export const ORDER_STATUSES = [
  "PENDING",
  "CREDIT_HOLD",
  "CONFIRMED",
  "DISPATCHED",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** An order as taken on the phone (prices are not sent: the server prices it). */
export const orderInputSchema = z.object({
  clientUuid: z.uuid(),
  pharmacyId: z.string().min(1).max(40),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(40),
        qty: z.number().int().min(1).max(MAX_LINE_QTY),
      }),
    )
    .min(1)
    .max(MAX_ORDER_LINES)
    .refine((ls) => new Set(ls.map((l) => l.productId)).size === ls.length, "duplicate_product"),
  note: optionalText(300),
});
export type OrderInput = z.input<typeof orderInputSchema>;
export type OrderData = z.output<typeof orderInputSchema>;

export const orderListQuerySchema = listQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  pharmacyId: z.string().max(40).optional(),
  /** Only orders the viewer took. */
  mine: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
export type OrderListQuery = z.output<typeof orderListQuerySchema>;

export type OrderDto = {
  id: string;
  orderNo: string;
  clientUuid: string;
  status: OrderStatus;
  pharmacy: { id: string; name: string; address: string };
  mpo: { id: string; name: string };
  depot: { id: string; code: string; name: string };
  /** Decimal strings. */
  total: string;
  creditLimit: string;
  dueAmount: string;
  note: string | null;
  orderedAt: string;
  items: {
    productId: string;
    code: string;
    name: string;
    qty: number;
    unitPrice: string;
    lineTotal: string;
  }[];
};
