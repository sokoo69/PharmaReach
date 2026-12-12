import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
// The signed-in user's own row; super admins have no tenant, so this reads by id unscoped.
import { unscopedDb } from "@/lib/db";
import { TwoFactorSettings } from "@/modules/auth/components/two-factor-settings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("security");
  return { title: t("title") };
}

export default async function SecurityPage() {
  const [session, t] = await Promise.all([requireSession(), getTranslations("security")]);
  if (session.user.impersonation) return <Forbidden />;
  const user = await unscopedDb.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: { twoFactorEnabled: true, twoFactorBackupCodes: true },
  });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{t("title")}</h1>
        <p className="mt-1 text-sm text-slate-600">{t("subtitle")}</p>
      </div>
      <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">{t("twoFactor.title")}</h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">{t("twoFactor.description")}</p>
        <TwoFactorSettings
          enabled={user.twoFactorEnabled}
          backupCodesLeft={user.twoFactorBackupCodes.length}
        />
      </section>
    </div>
  );
}
