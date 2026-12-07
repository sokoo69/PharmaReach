import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DuesView } from "@/modules/dues/components/dues-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dues"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.payment.read)) return <Forbidden />;
  return <DuesView canCollect={can(user, PERMS.payment.create)} />;
}
