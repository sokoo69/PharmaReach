import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { IncentivesView } from "@/modules/incentives/components/incentives-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("incentives"))("title") };
}

/** Leaderboard, live achievement and incentives for people in scope; the policy (incentive:manage proposes, incentive:approve approves). */
export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.incentive.read) || !can(user, PERMS.target.read)) return <Forbidden />;
  return (
    <IncentivesView
      userId={user.id}
      canManage={can(user, PERMS.incentive.manage)}
      canApprove={can(user, PERMS.incentive.approve)}
    />
  );
}
