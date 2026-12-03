import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DistributorsView } from "@/modules/distributors/components/distributors-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("distributorsPage"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.distributor.read)) return <Forbidden />;
  return <DistributorsView canManage={can(user, PERMS.distributor.manage)} />;
}
