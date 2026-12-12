import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalOrders } from "@/modules/portal/components/portal-orders";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("portal"))("ordersTitle") };
}

export default function Page() {
  return <PortalOrders />;
}
