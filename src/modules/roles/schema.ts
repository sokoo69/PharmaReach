import { z } from "zod";
import { isPermission, PERMISSIONS, type Permission } from "@/lib/permissions";

export const roleInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).nullish(),
  permissions: z
    .array(z.string())
    .max(PERMISSIONS.length)
    .refine((list) => list.every(isPermission), { message: "unknown_permission" })
    .transform((list) => [...new Set(list)].sort() as Permission[]),
});
export type RoleInput = z.input<typeof roleInputSchema>;

export type RoleDto = {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
};
