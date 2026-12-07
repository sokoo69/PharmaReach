import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ReturnsView } from "@/modules/returns/components/returns-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("returns"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.return.read)) return <Forbidden />;
  return (
    <ReturnsView
      canCreate={can(user, PERMS.return.create)}
      canDecide={can(user, PERMS.return.approve)}
    />
  );
}
