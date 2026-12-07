import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { OrdersView } from "@/modules/orders/components/orders-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ordersPage"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.order.read)) return <Forbidden />;
  return (
    <OrdersView
      perms={{
        approve: can(user, PERMS.order.approve),
        dispatch: can(user, PERMS.order.dispatch),
        deliver: can(user, PERMS.order.deliver),
        credit: can(user, PERMS.pharmacy.credit),
      }}
    />
  );
}
