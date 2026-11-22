import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TenantsView } from "@/modules/tenants/components/tenants-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tenantsPage"))("title") };
}

export default function TenantsPage() {
  return <TenantsView />;
}
