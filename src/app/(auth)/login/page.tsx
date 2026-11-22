import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LoginForm } from "@/modules/auth/components/login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("title") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [t, tApp, params] = await Promise.all([
    getTranslations("auth"),
    getTranslations("app"),
    searchParams,
  ]);
  const callbackUrl = typeof params.callbackUrl === "string" ? params.callbackUrl : undefined;

  return (
    <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-brand-700 text-lg font-semibold">{tApp("name")}</p>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">{t("title")}</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">{t("subtitle")}</p>
      <LoginForm callbackUrl={callbackUrl} />
    </div>
  );
}
