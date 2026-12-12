import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlansView } from "@/modules/platform/components/plans-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("platform"))("plans.title") };
}

export default function Page() {
  return <PlansView />;
}
