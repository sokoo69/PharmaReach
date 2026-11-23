import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DoctorForm } from "@/modules/doctors/components/doctor-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("doctorsPage"))("createTitle") };
}

export default async function NewDoctorPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.doctor.create)) return <Forbidden />;
  return <DoctorForm canEdit canDelete={false} />;
}
