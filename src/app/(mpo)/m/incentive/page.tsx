import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MyIncentive } from "@/modules/incentives/components/my-incentive";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("incentives"))("myTitle") };
}

/** MPO: own achievement and incentive breakdown. */
export default async function MyIncentivePage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.incentive.read)) return <Forbidden />;
  return <MyIncentive />;
}
