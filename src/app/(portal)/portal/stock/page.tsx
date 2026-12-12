import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalStock } from "@/modules/portal/components/portal-stock";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("portal"))("stockTitle") };
}

export default function Page() {
  return <PortalStock />;
}
