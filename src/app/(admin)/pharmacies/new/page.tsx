import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { PharmacyForm } from "@/modules/pharmacies/components/pharmacy-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pharmaciesPage"))("createTitle") };
}

export default async function NewPharmacyPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.pharmacy.create)) return <Forbidden />;
  return <PharmacyForm canEdit canDelete={false} canCredit={can(user, PERMS.pharmacy.credit)} />;
}
