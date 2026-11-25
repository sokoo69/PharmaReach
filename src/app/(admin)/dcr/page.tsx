import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DcrListView } from "@/modules/dcr/components/dcr-list-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dcrList"))("title") };
}

export default async function DcrListPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.dcr.read)) return <Forbidden />;
  return <DcrListView />;
}
