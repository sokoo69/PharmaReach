import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { RoleBuilder } from "@/modules/roles/components/role-builder";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("rolesPage"))("createTitle") };
}

export default async function NewRolePage({ searchParams }: PageProps<"/roles/new">) {
  const [{ user }, params] = await Promise.all([requireSession(), searchParams]);
  if (!can(user, PERMS.role.manage)) return <Forbidden />;
  const from = typeof params.from === "string" ? params.from : undefined;
  return <RoleBuilder fromRoleId={from} canManage actorPermissions={user.heldPermissions} />;
}
