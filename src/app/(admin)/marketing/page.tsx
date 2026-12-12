import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can, canAll } from "@/lib/rbac";
import { MarketingView } from "@/modules/marketing/components/marketing-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("marketing"))("title") };
}

/** Product / Marketing Manager: focus products, literature and sample allocation. */
export default async function Page() {
  const { user } = await requireSession();
  if (!canAll(user, [PERMS.product.read, PERMS.sample.read, PERMS.org.national])) {
    return <Forbidden />;
  }
  return <MarketingView canManage={can(user, PERMS.product.manage)} />;
}
