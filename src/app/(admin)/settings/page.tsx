import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { CompanySettingsForm } from "@/modules/settings/components/company-settings-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("companySettings"))("title") };
}

/** Company settings for admins; everyone else only has personal security settings. */
export default async function SettingsPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("companySettings")]);
  if (!can(user, PERMS.settings.manage)) redirect("/settings/security");

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <CompanySettingsForm />
      <Link
        href="/settings/security"
        className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
      >
        {t("securityLink")}
        <ChevronRight className="size-4 text-slate-500" aria-hidden />
      </Link>
    </div>
  );
}
