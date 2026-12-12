import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";
import type { PlanFeature, SubscriptionState, Usage } from "./plans";

export const PROVIDERS = ["SSLCOMMERZ", "BKASH"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const checkoutSchema = z
  .object({ planCode: z.string().min(1).max(40), provider: z.enum(PROVIDERS) })
  .strict();
export type CheckoutInput = z.input<typeof checkoutSchema>;

export const stubOutcomeSchema = z
  .object({ reference: z.string().min(1).max(60), paid: z.boolean() })
  .strict();

export const invoiceListQuerySchema = listQuerySchema;

export type PlanDto = {
  code: string;
  name: string;
  /** BDT per month, Decimal string. */
  priceMonthly: string;
  maxUsers: number | null;
  maxMpos: number | null;
  features: PlanFeature[];
};

export type BillingOverview = {
  state: SubscriptionState;
  /** The plan the company subscribed to (may have expired); null = never. */
  subscribed: { code: string; name: string; periodEnd: string | null } | null;
  /** The plan whose rules apply now. */
  active: { code: string; name: string };
  usage: Usage;
  plans: PlanDto[];
  /** False when no payment gateway is set up on this server. */
  canPay: boolean;
};

export type InvoiceStatus = "OPEN" | "PAID" | "VOID";
export type InvoiceDto = {
  id: string;
  number: string;
  planName: string;
  amount: string;
  status: InvoiceStatus;
  createdAt: string;
  paidAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  /** How it was paid. */
  provider: Provider | null;
};

export type CheckoutResult = { reference: string; redirectUrl: string };
export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUND_DUE" | "REFUNDED";
export type PaymentResult = { reference: string; status: PaymentStatus; planName: string };
