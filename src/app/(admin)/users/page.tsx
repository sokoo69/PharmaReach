import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { UsersTable } from "@/modules/users/components/users-table";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("usersPage"))("title") };
}

export default async function UsersPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.user.read)) return <Forbidden />;
  return (
    <UsersTable
      actorId={user.id}
      canAssign={can(user, PERMS.role.assign)}
      canCreate={can(user, PERMS.user.create)}
      canUpdate={can(user, PERMS.user.update)}
      actorPermissions={user.heldPermissions}
    />
  );
}
