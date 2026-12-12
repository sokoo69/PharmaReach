import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";
import { CATEGORIES, type Category, type Channels, type NotificationParams } from "./catalog";

export const notificationListQuerySchema = listQuerySchema.omit({ q: true }).extend({
  unread: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
export type NotificationListQuery = z.output<typeof notificationListQuerySchema>;

/** Mark some, or everything unread, as read. */
export const markReadSchema = z.union([
  z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(100) }),
  z.object({ all: z.literal(true) }),
]);
export type MarkReadInput = z.infer<typeof markReadSchema>;

export const preferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum(CATEGORIES),
        inApp: z.boolean(),
        email: z.boolean(),
        sms: z.boolean(),
      }),
    )
    .min(1)
    .max(CATEGORIES.length)
    .refine((rows) => new Set(rows.map((r) => r.category)).size === rows.length, "duplicate"),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

export type NotificationDto = {
  id: string;
  type: string;
  params: NotificationParams;
  readAt: string | null;
  createdAt: string;
};
export type PreferencesDto = {
  /** Where messages would go; null = no address on the profile, so the channel cannot be used. */
  email: string | null;
  phone: string | null;
  preferences: ({ category: Category } & Channels)[];
};
