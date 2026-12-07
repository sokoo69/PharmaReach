import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ExpensesView } from "@/modules/expenses/components/expenses-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("expenses"))("title") };
}

/** Area managers approve daily DA/TA claims; Accounts reimburses them per MPO and month. */
export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.expense.read)) return <Forbidden />;
  return (
    <ExpensesView
      userId={user.id}
      canDecide={can(user, PERMS.expense.approve)}
      canReimburse={can(user, PERMS.expense.reimburse)}
      canExport={can(user, PERMS.report.export)}
    />
  );
}
