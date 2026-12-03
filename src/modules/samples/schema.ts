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

// ---- Monthly count (reconciliation) ----

export const countInputSchema = z.object({
  lines: z
    .array(
      z.object({
        batchId: z.string().min(1).max(40),
        counted: z.number().int().min(0).max(MAX_BATCH_QTY),
      }),
    )
    .max(500)
    .refine((ls) => new Set(ls.map((l) => l.batchId)).size === ls.length, "duplicate_batch"),
  note: z.string().trim().max(500).nullish(),
});
export type CountInput = z.input<typeof countInputSchema>;

export const countDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z.string().trim().max(500).default(""),
});
export type CountDecisionInput = z.input<typeof countDecisionSchema>;

export type SampleCountStatus = "SUBMITTED" | "APPROVED" | "REJECTED";

export type CountLineDto = {
  batch: { id: string; batchNo: string; expiry: string };
  product: { id: string; code: string; name: string };
  systemQty: number;
  countedQty: number;
  /** counted − system. */
  diff: number;
};

export type SampleCountDto = {
  id: string;
  month: string;
  status: SampleCountStatus;
  mpo: { id: string; name: string };
  approver: { id: string; name: string };
  note: string | null;
  submittedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: CountLineDto[];
  /** Units off in either direction. */
  mismatch: number;
};

/** The MPO's count screen: what the ledger says they hold now, and this month's count if any. */
export type MyCountScreen = {
  month: string;
  held: { batch: CountLineDto["batch"]; product: CountLineDto["product"]; qty: number }[];
  count: SampleCountDto | null;
};

// ---- Misuse alerts ----

export const SAMPLE_ALERT_STATUSES = ["OPEN", "RESOLVED"] as const;
export type SampleAlertStatus = (typeof SAMPLE_ALERT_STATUSES)[number];

export const alertResolveSchema = z.object({ note: z.string().trim().max(500).default("") });

export type SampleAlertDto = {
  id: string;
  kind: "DOCTOR_EXCESS" | "STOCK_MISMATCH";
  status: SampleAlertStatus;
  month: string;
  /** DOCTOR_EXCESS: the doctor's month total; STOCK_MISMATCH: units off. */
  qty: number;
  threshold: number;
  createdAt: string;
  updatedAt: string;
  mpo: { id: string; name: string };
  doctor: { id: string; name: string } | null;
  countId: string | null;
  resolved: { at: string; by: string; note: string | null } | null;
};
