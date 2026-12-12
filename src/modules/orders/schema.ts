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
  "REJECTED",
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
  /** Who delivers it, chosen at dispatch; null = the depot itself. */
  distributor: { id: string; code: string; name: string } | null;
  /** Decimal strings. */
  total: string;
  creditLimit: string;
  dueAmount: string;
  note: string | null;
  receivedBy: string | null;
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

/** One order with its timeline, the batches it shipped from, and today's credit figures. */
export type OrderDetailDto = OrderDto & {
  events: { status: OrderStatus; at: string; actor: string; note: string | null }[];
  allocations: {
    productId: string;
    productName: string;
    batchNo: string;
    expiry: string;
    qty: number;
  }[];
  /** Now (not at ordering): for the approval decision. Decimal strings. */
  credit: { creditLimit: string; dueAmount: string; openApproved: string; available: string };
};

export const approveSchema = z.object({
  note: optionalText(300),
  /** Approve even over the credit limit (needs pharmacy:credit). */
  overrideCredit: z.boolean().default(false),
});
export const rejectSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const dispatchSchema = z.object({
  note: optionalText(300),
  /** Hand it to this distributor (of the order's depot) for delivery. */
  distributorId: z.string().min(1).max(40).nullish(),
});
export const deliverSchema = z.object({
  receivedBy: z.string().trim().min(2).max(120),
  note: optionalText(300),
});

/** What dispatch would take from the depot, earliest expiry first (nothing is reserved). */
export type DispatchPreview = {
  /** Active distributors of the depot who can deliver it. */
  distributors: { id: string; code: string; name: string }[];
  ok: boolean;
  picks: { productId: string; productName: string; batchNo: string; expiry: string; qty: number }[];
  short: { productId: string; productName: string; need: number; have: number }[];
};
