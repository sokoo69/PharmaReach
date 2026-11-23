import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ImportWizard } from "@/modules/imports/components/import-wizard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("imports"))("PHARMACY.title") };
}

export default async function ImportPharmaciesPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.pharmacy.create)) return <Forbidden />;
  return <ImportWizard type="PHARMACY" />;
}
