import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { buttonClasses } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { ApprovalsList } from "@/modules/tour-plans/components/approvals-list";
import { MyPlans } from "@/modules/tour-plans/components/my-plans";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tourPlans"))("title") };
}

export default async function TourPlansPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("tourPlans")]);
  if (!can(user, PERMS.tourplan.read)) return <Forbidden />;
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Link href="/tour-plans/deviation" className={buttonClasses({ variant: "secondary" })}>
            <BarChart3 className="size-4" aria-hidden />
            {t("plannedVsActual")}
          </Link>
        }
      />
      {can(user, PERMS.tourplan.approve) && <ApprovalsList />}
      {can(user, PERMS.tourplan.create) && <MyPlans />}
    </div>
  );
}
