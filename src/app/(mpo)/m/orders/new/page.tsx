import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { OrderForm } from "@/modules/orders/components/order-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("orders"))("newOrder") };
}

/** Take a pharmacy order (from saved data; works offline). */
export default async function NewOrderPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.order.create)) return <Forbidden />;
  return <OrderForm userId={user.id} />;
}
