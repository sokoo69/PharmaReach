import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RevenueView } from "@/modules/platform/components/revenue-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("platform"))("revenue.title") };
}

export default function Page() {
  return <RevenueView />;
}
