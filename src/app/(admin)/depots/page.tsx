import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DepotsView } from "@/modules/depots/components/depots-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("depotsPage"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.depot.read)) return <Forbidden />;
  return <DepotsView canManage={can(user, PERMS.depot.manage)} />;
}
