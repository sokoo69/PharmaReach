import { z } from "zod";

/**
 * BDT amount >= 0 with up to 2 decimals, kept as a string end to end (Prisma Decimal on the server,
 * never float). Accepts numbers too; "" is invalid.
 */
export const amountSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v), { message: "invalid_amount" });

const HUNDRED = BigInt(100);

/** Paisa (integer) → "taka.paisa" string. */
export function paisaToTaka(paisa: bigint): string {
  const neg = paisa < BigInt(0);
  const abs = neg ? -paisa : paisa;
  return `${neg ? "-" : ""}${abs / HUNDRED}.${String(abs % HUNDRED).padStart(2, "0")}`;
}

/** A Prisma Decimal (or null) as paisa. Decimals keep 2 places, so this is exact. */
export function decimalToPaisa(d: { toFixed: (n: number) => string } | null | undefined): bigint {
  if (!d) return BigInt(0);
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(d.toFixed(2));
  if (!m) throw new Error(`Not an amount: ${d.toFixed(2)}`);
  const v = BigInt(m[2]!) * HUNDRED + BigInt(m[3]!);
  return m[1] ? -v : v;
}
