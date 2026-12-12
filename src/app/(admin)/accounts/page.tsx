import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can, canAll } from "@/lib/rbac";
import { AccountsView } from "@/modules/accounts/components/accounts-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("accounts"))("title") };
}

/** Accounts / HR: pending expenses, incentive payout status, attendance summary. */
export default async function Page() {
  const { user } = await requireSession();
  if (
    !canAll(user, [
      PERMS.expense.read,
      PERMS.incentive.read,
      PERMS.attendance.read,
      PERMS.org.national,
    ])
  ) {
    return <Forbidden />;
  }
  return <AccountsView canPay={can(user, PERMS.incentive.payout)} />;
}
