import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ProductsView } from "@/modules/products/components/products-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("productsPage"))("title") };
}

export default async function ProductsPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.product.read)) return <Forbidden />;
  return <ProductsView canManage={can(user, PERMS.product.manage)} />;
}
