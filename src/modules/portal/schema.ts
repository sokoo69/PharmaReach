import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";

/** A distributor only ever sees orders handed to them: on the way, or delivered. */
export const PORTAL_STATUSES = ["DISPATCHED", "DELIVERED"] as const;
export type PortalStatus = (typeof PORTAL_STATUSES)[number];

export const portalOrdersQuerySchema = listQuerySchema.extend({
  status: z.enum(PORTAL_STATUSES).optional(),
});
export type PortalOrdersQuery = z.output<typeof portalOrdersQuerySchema>;

export const portalDuesQuerySchema = listQuerySchema.extend({
  filter: z.enum(["due", "all"]).default("due"),
});
export type PortalDuesQuery = z.output<typeof portalDuesQuerySchema>;

type Ref = { id: string; code: string; name: string };

/** Money fields are Decimal strings. */
export type PortalSummary = {
  distributor: Ref;
  depot: { name: string; phone: string | null };
  toDeliver: { count: number; value: string };
  deliveredThisMonth: { count: number; value: string };
  /** Due of the pharmacies they deliver to. */
  due: { pharmacies: number; total: string };
};

export type PortalOrderDto = {
  id: string;
  orderNo: string;
  status: PortalStatus;
  pharmacy: { id: string; name: string; address: string; phone: string | null };
  total: string;
  orderedAt: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  receivedBy: string | null;
  items: { productId: string; name: string; qty: number; unitPrice: string; lineTotal: string }[];
};

export type PortalStockRow = {
  stockItemId: string;
  product: { code: string; name: string };
  batchNo: string;
  expiry: string;
  /** Dispatched to the distributor and not delivered yet. */
  inHand: number;
  deliveredThisMonth: number;
};

export type PortalDueRow = {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  /** What the pharmacy owes the company today. */
  due: string;
  /** Value this distributor delivered to them, ever. */
  deliveredValue: string;
};
