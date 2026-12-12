import { z } from "zod";

export const impersonationReason = z.string().trim().min(5).max(300);
