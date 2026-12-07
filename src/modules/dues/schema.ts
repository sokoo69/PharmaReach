import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { amountSchema } from "@/lib/money";
import { listQuerySchema } from "@/lib/pagination";
import { optionalText } from "@/modules/depots/schema";
import type { EntryKind } from "./rules";

export const PAYMENT_METHODS = ["CASH", "BANK", "MOBILE", "CHEQUE"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const paymentInputSchema = z.object({
  pharmacyId: z.string().min(1).max(40),
  amount: amountSchema.refine((v) => Number(v) > 0, { message: "invalid_amount" }),
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(60),
  note: optionalText(300),
  receivedOn: z.string().refine(isIsoDay, { message: "invalid_date" }),
});
export type PaymentInput = z.input<typeof paymentInputSchema>;
export type PaymentData = z.output<typeof paymentInputSchema>;

/** Payments may be entered up to this many days late, never for a future day. */
export const PAYMENT_BACKDATE_DAYS = 90;

export const outstandingQuerySchema = listQuerySchema.extend({
  /** "due": due > 0 (default); "over": due above the credit limit; "all". */
  filter: z.enum(["due", "over", "all"]).default("due"),
});
export type OutstandingQuery = z.output<typeof outstandingQuerySchema>;

export type OutstandingRow = {
  id: string;
  name: string;
  address: string;
  territory: { code: string; name: string };
  status: "ACTIVE" | "INACTIVE" | "BLOCKED";
  /** Decimal strings. */
  creditLimit: string;
  dueAmount: string;
  /** Approved or dispatched orders, not yet in the due. */
  openOrders: string;
  /** creditLimit − due − openOrders. */
  available: string;
  overLimit: boolean;
  lastPayment: { amount: string; on: string } | null;
};

export type StatementDto = {
  pharmacy: OutstandingRow;
  entries: {
    id: string;
    kind: EntryKind;
    at: string;
    amount: string;
    /** Order no., payment method + reference, or claim no. */
    ref: string;
    balanceAfter: string;
  }[];
};

export type PaymentDto = {
  id: string;
  pharmacyId: string;
  amount: string;
  method: PaymentMethod;
  reference: string | null;
  receivedOn: string;
  dueAfter: string;
};
