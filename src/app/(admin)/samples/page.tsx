import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { SamplesView } from "@/modules/samples/components/samples-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("samples"))("title") };
}

export default async function SamplesPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.sample.read)) return <Forbidden />;
  return <SamplesView canAllocate={can(user, PERMS.sample.allocate)} />;
}
