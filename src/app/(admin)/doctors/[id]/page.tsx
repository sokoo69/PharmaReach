import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DoctorLoader } from "@/modules/doctors/components/doctor-loader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("doctorsPage"))("title") };
}

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ user }, { id }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.doctor.read)) return <Forbidden />;
  return (
    <DoctorLoader
      id={id}
      canEdit={can(user, PERMS.doctor.update)}
      canDelete={can(user, PERMS.doctor.delete)}
    />
  );
}
