import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { TargetsView } from "@/modules/targets/components/targets-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("targets"))("title") };
}

/** National Sales Manager: set targets, follow achievement, import primary sales. */
export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.target.read)) return <Forbidden />;
  return (
    <TargetsView
      canManage={can(user, PERMS.target.manage)}
      canSales={can(user, PERMS.sales.read)}
      canImport={can(user, PERMS.sales.import)}
    />
  );
}
