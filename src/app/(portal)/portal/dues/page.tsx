import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalDues } from "@/modules/portal/components/portal-dues";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("portal"))("duesTitle") };
}

export default function Page() {
  return <PortalDues />;
}
