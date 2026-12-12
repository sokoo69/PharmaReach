import { z } from "zod";
import { amountSchema } from "@/lib/money";
import { listQuerySchema } from "@/lib/pagination";

/** Positive BDT price, a decimal string (never float). At most 10 integer digits: Decimal(12, 2). */
export const priceSchema = amountSchema
  .refine((v) => /^\d{1,10}(\.|$)/.test(v), { message: "invalid_price" })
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

/** Marketing changes only these two, so a price edited meanwhile is never put back. */
export const promotionSchema = z.object({ isFocus: z.boolean(), literatureUrl }).strict();
export type PromotionInput = z.input<typeof promotionSchema>;
export type PromotionData = z.output<typeof promotionSchema>;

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
