import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";
import { normalizeBdPhone } from "@/lib/phone";

export const assignRolesSchema = z.object({
  roleIds: z
    .array(z.string().min(1).max(40))
    .max(20)
    .transform((ids) => [...new Set(ids)]),
});
export type AssignRolesInput = z.input<typeof assignRolesSchema>;

export type UserListItem = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  roles: { id: string; key: string | null; name: string }[];
};

export const USER_STATUSES = ["INVITED", "ACTIVE", "DISABLED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** "" or missing → null. */
const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .refine((v) => v === "" || z.email().safeParse(v).success, { message: "invalid_email" })
  .nullish()
  .transform((v) => v || null);

/** Bangladeshi mobile, stored as E.164 (+8801XXXXXXXXX). "" or missing → null. */
const optionalPhone = z
  .string()
  .trim()
  .max(20)
  .refine((v) => v === "" || normalizeBdPhone(v) !== null, { message: "invalid_phone" })
  .nullish()
  .transform((v) => (v ? normalizeBdPhone(v) : null));

const profileFields = {
  name: z.string().trim().min(2).max(80),
  email: optionalEmail,
  phone: optionalPhone,
};
const hasContact = (v: { email: string | null; phone: string | null }) =>
  Boolean(v.email || v.phone);
const contactRule = { message: "contact_required", path: ["email"] };

export const userCreateSchema = z
  .object({
    ...profileFields,
    status: z.enum(USER_STATUSES).default("ACTIVE"),
    roleIds: assignRolesSchema.shape.roleIds.default([]),
  })
  .refine(hasContact, contactRule);
export type UserCreateInput = z.input<typeof userCreateSchema>;
export type UserCreateData = z.output<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({ ...profileFields, status: z.enum(USER_STATUSES) })
  .refine(hasContact, contactRule);
export type UserUpdateInput = z.input<typeof userUpdateSchema>;
export type UserUpdateData = z.output<typeof userUpdateSchema>;

export const userListQuerySchema = listQuerySchema.extend({
  status: z.enum(USER_STATUSES).optional(),
});
export type UserListQuery = z.output<typeof userListQuerySchema>;

/** temporaryPassword is set only when the user has an email; shown once. */
export type UserCreated = { user: UserListItem; temporaryPassword: string | null };
