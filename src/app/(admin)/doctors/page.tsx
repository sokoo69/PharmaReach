import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DoctorsView } from "@/modules/doctors/components/doctors-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("doctorsPage"))("title") };
}

export default async function DoctorsPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.doctor.read)) return <Forbidden />;
  return <DoctorsView canCreate={can(user, PERMS.doctor.create)} />;
}
