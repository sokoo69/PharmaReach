import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { VisitPanel } from "@/modules/dcr/components/visit-panel";
import { DoctorSearch } from "@/modules/mpo/components/doctor-search";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("visit") };
}

/** Visit tab: GPS check-in / check-out for field users; doctor lookup for everyone else. */
export default async function MpoVisitPage() {
  const { user } = await requireSession();
  return can(user, PERMS.dcr.create) ? <VisitPanel userId={user.id} /> : <DoctorSearch />;
}
