import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { UserDetailView } from "@/modules/users/components/user-detail-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("usersPage"))("title") };
}

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ user }, { id }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.user.read)) return <Forbidden />;
  return (
    <UserDetailView
      userId={id}
      canUpdate={can(user, PERMS.user.update)}
      canAssignRoles={can(user, PERMS.role.assign)}
      canReadOrg={can(user, PERMS.org.read)}
      canManageOrg={can(user, PERMS.org.manage)}
      actorPermissions={user.heldPermissions}
    />
  );
}
