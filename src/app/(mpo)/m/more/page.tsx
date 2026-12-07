import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MORE_ITEMS, MoreMenu } from "@/modules/mpo/components/more-menu";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("more") };
}

export default async function MpoMorePage() {
  const { user } = await requireSession();
  const items = [
    can(user, PERMS.doctor.read) && MORE_ITEMS.doctors,
    can(user, PERMS.pharmacy.read) && MORE_ITEMS.pharmacies,
    can(user, PERMS.tourplan.read) && MORE_ITEMS.plans,
    can(user, PERMS.tourplan.read) && MORE_ITEMS.deviation,
    can(user, PERMS.dcr.read) && MORE_ITEMS.daily,
    can(user, PERMS.sample.read) && MORE_ITEMS.samples,
    can(user, PERMS.return.create) && MORE_ITEMS.returns,
    can(user, PERMS.leave.create) && MORE_ITEMS.leave,
    can(user, PERMS.expense.create) && MORE_ITEMS.expense,
    can(user, PERMS.incentive.read) && MORE_ITEMS.incentive,
    MORE_ITEMS.security,
    MORE_ITEMS.web,
  ].filter((i) => i !== false);
  return <MoreMenu items={items} />;
}
