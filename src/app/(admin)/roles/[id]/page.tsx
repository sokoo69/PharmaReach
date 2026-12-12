import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { RoleBuilder } from "@/modules/roles/components/role-builder";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("rolesPage"))("viewTitle") };
}

export default async function RolePage({ params }: PageProps<"/roles/[id]">) {
  const [{ user }, { id }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.role.read)) return <Forbidden />;
  return (
    <RoleBuilder
      roleId={id}
      canManage={can(user, PERMS.role.manage)}
      actorPermissions={user.heldPermissions}
    />
  );
}
