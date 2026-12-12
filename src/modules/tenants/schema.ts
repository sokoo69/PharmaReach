import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";
import type { SubscriptionState } from "@/modules/billing/plans";

export const TENANT_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

const RESERVED_SLUGS = new Set(["admin", "api", "app", "login", "platform", "super", "www"]);

/** Lowercase letters, digits and inner dashes, 3 to 40 characters. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, { message: "invalid_slug" })
  .refine((s) => !RESERVED_SLUGS.has(s), { message: "reserved_slug" });

export const tenantCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: slugSchema,
  admin: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().pipe(z.email()),
  }),
});
export type TenantCreateInput = z.input<typeof tenantCreateSchema>;

export const tenantStatusSchema = z.object({ status: z.enum(TENANT_STATUSES) });

export const tenantListQuerySchema = listQuerySchema.extend({
  status: z.enum(TENANT_STATUSES).optional(),
});

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export type TenantDto = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  userCount: number;
  mpoCount: number;
  /** The open subscription; null = never had one (Free). */
  plan: { name: string; state: SubscriptionState } | null;
  createdAt: string;
};

export type TenantCreated = {
  tenant: TenantDto;
  /** Shown once to the super admin; never stored in plain text or logged. */
  admin: { email: string; temporaryPassword: string };
};
