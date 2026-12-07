import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MpoReturns } from "@/modules/returns/components/mpo-returns";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("returns"))("title") };
}

/** Return claims filed for pharmacies in the MPO's territory. */
export default async function MpoReturnsPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.return.create)) return <Forbidden />;
  return <MpoReturns />;
}
