import { z } from "zod";

/** Emails are stored and compared lowercased. */
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;
