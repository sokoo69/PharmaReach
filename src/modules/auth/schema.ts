import { z } from "zod";
import { normalizeBdPhone } from "@/lib/phone";

/** Emails are stored and compared lowercased. */
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Bangladeshi mobile number, normalized to E.164 (+8801XXXXXXXXX). */
export const phoneSchema = z
  .string()
  .max(20)
  .transform((value, ctx) => {
    const phone = normalizeBdPhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "invalid_phone" });
      return z.NEVER;
    }
    return phone;
  });

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/);
export const otpRequestSchema = z.object({ phone: phoneSchema });
export const otpLoginSchema = z.object({ phone: phoneSchema, code: otpCodeSchema });

/** A 6-digit TOTP code or a backup code (xxxx-xxxx, dash optional). */
export const secondFactorCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(\d{6}|[a-z0-9]{4}-?[a-z0-9]{4})$/);
export const twoFactorLoginSchema = z.object({ code: secondFactorCodeSchema });
