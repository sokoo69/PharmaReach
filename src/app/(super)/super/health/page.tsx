import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { HealthView } from "@/modules/platform/components/health-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("platform"))("health.title") };
}

export default function Page() {
  return <HealthView />;
}
