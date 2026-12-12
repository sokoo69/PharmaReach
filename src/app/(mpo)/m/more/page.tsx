import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MoreMenu, type MoreItem } from "@/modules/mpo/components/more-menu";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("more") };
}

export default async function MpoMorePage() {
  const { user } = await requireSession();
  const items = (
    [
      can(user, PERMS.doctor.read) && "doctors",
      can(user, PERMS.pharmacy.read) && "pharmacies",
      can(user, PERMS.tourplan.read) && "plans",
      can(user, PERMS.tourplan.read) && "deviation",
      can(user, PERMS.dcr.read) && "daily",
      can(user, PERMS.sample.read) && "samples",
      can(user, PERMS.return.create) && "returns",
      can(user, PERMS.leave.create) && "leave",
      can(user, PERMS.expense.create) && "expense",
      can(user, PERMS.incentive.read) && "incentive",
      "security",
      "web",
    ] as const
  ).filter((i): i is MoreItem => i !== false);
  return <MoreMenu items={items} />;
}
