import { z } from "zod";
import { latSchema, lngSchema } from "@/lib/geo";
import { amountSchema } from "@/lib/money";
import { listQuerySchema } from "@/lib/pagination";
import { normalizeBdPhone } from "@/lib/phone";

export const PHARMACY_STATUSES = ["ACTIVE", "INACTIVE", "BLOCKED"] as const;
export type PharmacyStatus = (typeof PHARMACY_STATUSES)[number];

/** "" or missing → null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const optionalPhone = z
  .string()
  .trim()
  .max(20)
  .refine((v) => v === "" || normalizeBdPhone(v) !== null, { message: "invalid_phone" })
  .nullish()
  .transform((v) => (v ? normalizeBdPhone(v) : null));

/** Up to 12 integer digits: Decimal(14, 2). */
const creditLimit = amountSchema.refine((v) => /^\d{1,12}(\.|$)/.test(v), {
  message: "invalid_amount",
});

/**
 * dueAmount is not accepted: orders and payments maintain it. creditLimit and status are optional;
 * when sent they need pharmacy:credit unless unchanged (checked in the service).
 */
export const pharmacyInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  ownerName: optionalText(120),
  phone: optionalPhone,
  address: z.string().trim().max(300).default(""),
  lat: latSchema,
  lng: lngSchema,
  territoryId: z.string().min(1).max(40),
  creditLimit: creditLimit.optional(),
  status: z.enum(PHARMACY_STATUSES).optional(),
});
export type PharmacyInput = z.input<typeof pharmacyInputSchema>;
export type PharmacyData = z.output<typeof pharmacyInputSchema>;

export const pharmacyListQuerySchema = listQuerySchema.extend({
  status: z.enum(PHARMACY_STATUSES).optional(),
  territoryId: z.string().max(40).optional(),
  /** Only pharmacies whose due is above their credit limit. */
  overLimit: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
export type PharmacyListQuery = z.output<typeof pharmacyListQuerySchema>;

export type PharmacyDto = {
  id: string;
  name: string;
  ownerName: string | null;
  phone: string | null;
  address: string;
  lat: number;
  lng: number;
  territory: { id: string; code: string; name: string };
  /** Decimal strings, e.g. "50000.00". */
  creditLimit: string;
  dueAmount: string;
  status: PharmacyStatus;
};

export type PharmacyOptions = { territories: { id: string; code: string; name: string }[] };
