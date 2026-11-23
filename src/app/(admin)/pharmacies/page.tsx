import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { PharmaciesView } from "@/modules/pharmacies/components/pharmacies-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pharmaciesPage"))("title") };
}

export default async function PharmaciesPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.pharmacy.read)) return <Forbidden />;
  return <PharmaciesView canCreate={can(user, PERMS.pharmacy.create)} />;
}
