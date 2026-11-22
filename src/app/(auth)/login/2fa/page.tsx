import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TwoFactorForm } from "@/modules/auth/components/two-factor-form";
import { PENDING_2FA_COOKIE } from "@/modules/auth/constants";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("twoFactor");
  return { title: t("title") };
}

export default async function TwoFactorPage({ searchParams }: PageProps<"/login/2fa">) {
  const [t, params, jar] = await Promise.all([
    getTranslations("twoFactor"),
    searchParams,
    cookies(),
  ]);
  if (!jar.has(PENDING_2FA_COOKIE)) redirect("/login?code=2fa_expired");
  const callbackUrl = typeof params.callbackUrl === "string" ? params.callbackUrl : undefined;

  return (
    <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h1 className="text-xl font-semibold text-slate-900">{t("title")}</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">{t("subtitle")}</p>
      <TwoFactorForm callbackUrl={callbackUrl} />
      <Link href="/login" className="text-brand-700 mt-4 block text-center text-sm hover:underline">
        {t("backToLogin")}
      </Link>
    </div>
  );
}
