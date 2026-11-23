import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { OrgTreeView } from "@/modules/org/components/org-tree-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("orgPage"))("title") };
}

export default async function OrgPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.org.read)) return <Forbidden />;
  return <OrgTreeView canManage={can(user, PERMS.org.manage)} />;
}
