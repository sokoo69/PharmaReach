import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { InventoryView } from "@/modules/inventory/components/inventory-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("inventoryPage"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.inventory.read)) return <Forbidden />;
  return <InventoryView canManage={can(user, PERMS.inventory.manage)} />;
}
