import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ExpenseList } from "@/modules/expenses/components/expense-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("expenses"))("title") };
}

/** Line managers and Accounts/HR: daily DA/TA claims of people in scope. */
export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.expense.read)) return <Forbidden />;
  const t = await getTranslations("expenses");
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{t("title")}</h1>
        <p className="mt-1 text-sm text-slate-600">{t("subtitle")}</p>
      </div>
      <ExpenseList userId={user.id} canDecide={can(user, PERMS.expense.approve)} />
    </div>
  );
}
