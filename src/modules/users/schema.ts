import { z } from "zod";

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
  status: "INVITED" | "ACTIVE" | "DISABLED";
  roles: { id: string; key: string | null; name: string }[];
};
