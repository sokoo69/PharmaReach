import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";

/** BDT with up to 2 decimals, kept as a string end to end (Decimal on the server, never float). */
export const priceSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,10}(\.\d{1,2})?$/.test(v), { message: "invalid_price" })
  .refine((v) => Number(v) > 0, { message: "invalid_price" });

/** "" or missing → null. http(s) only, so a stored link can never run script. */
const literatureUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || z.url({ protocol: /^https?$/ }).safeParse(v).success, {
    message: "invalid_url",
  })
  .nullish()
  .transform((v) => v || null);

export const productInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, { message: "code_format" })
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  price: priceSchema,
  isFocus: z.boolean().default(false),
  literatureUrl,
});
export type ProductInput = z.input<typeof productInputSchema>;
export type ProductData = z.output<typeof productInputSchema>;

export const PRODUCT_FOCUS_FILTERS = ["focus", "regular"] as const;

export const productListQuerySchema = listQuerySchema.extend({
  focus: z.enum(PRODUCT_FOCUS_FILTERS).optional(),
});
export type ProductListQuery = z.output<typeof productListQuerySchema>;

export type ProductDto = {
  id: string;
  code: string;
  name: string;
  /** Decimal as a string, e.g. "12.50". */
  price: string;
  isFocus: boolean;
  literatureUrl: string | null;
};
