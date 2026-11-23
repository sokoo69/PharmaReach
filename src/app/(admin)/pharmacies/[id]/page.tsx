import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { PharmacyLoader } from "@/modules/pharmacies/components/pharmacy-loader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pharmaciesPage"))("title") };
}

export default async function PharmacyPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ user }, { id }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.pharmacy.read)) return <Forbidden />;
  return (
    <PharmacyLoader
      id={id}
      canEdit={can(user, PERMS.pharmacy.update)}
      canDelete={can(user, PERMS.pharmacy.delete)}
      canCredit={can(user, PERMS.pharmacy.credit)}
    />
  );
}
