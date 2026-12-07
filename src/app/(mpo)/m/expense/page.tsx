import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MyExpense } from "@/modules/expenses/components/my-expense";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("expenses"))("myTitle") };
}

/** MPO: daily DA/TA from the visit route. */
export default async function MyExpensePage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.expense.create)) return <Forbidden />;
  return <MyExpense userId={user.id} />;
}
