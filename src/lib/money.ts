import { z } from "zod";

/**
 * BDT amount >= 0 with up to 2 decimals, kept as a string end to end (Prisma Decimal on the server,
 * never float). Accepts numbers too; "" is invalid.
 */
export const amountSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v), { message: "invalid_amount" });
