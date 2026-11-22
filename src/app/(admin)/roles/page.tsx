import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { RolesList } from "@/modules/roles/components/roles-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("rolesPage"))("title") };
}

export default async function RolesPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.role.read)) return <Forbidden />;
  return <RolesList canManage={can(user, PERMS.role.manage)} />;
}
