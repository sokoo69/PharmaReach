import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ProductList } from "@/modules/mpo/components/product-list";
import { MpoOrderList } from "@/modules/orders/components/mpo-order-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("orders") };
}

/** Orders tab: the MPO's pharmacy orders (queued and sent); others see the offline price list. */
export default async function MpoOrdersPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("orders")]);
  if (!can(user, PERMS.order.create)) return <ProductList />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900">{t("title")}</h1>
        <Link
          href="/m/orders/new"
          className="bg-brand-600 hover:bg-brand-700 inline-flex h-11 items-center gap-1.5 rounded-md px-4 text-sm font-medium text-white"
        >
          <Plus className="size-4" aria-hidden />
          {t("newOrder")}
        </Link>
      </div>
      <MpoOrderList userId={user.id} />
    </div>
  );
}
