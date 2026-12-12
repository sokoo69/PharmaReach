import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TenantDetailView } from "@/modules/platform/components/tenant-detail-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("platform"))("tenant.title") };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TenantDetailView id={(await params).id} />;
}
