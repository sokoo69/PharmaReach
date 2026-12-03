import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { isGoogleEnabled } from "@/lib/auth";
import { GoogleButton } from "@/modules/auth/components/google-button";
import { LoginTabs } from "@/modules/auth/components/login-tabs";
import { loginErrorForCode, type LoginError } from "@/modules/auth/login-errors";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("title") };
}

/** Errors that arrive in the URL (Google callback, expired 2FA, Auth.js REST flow). */
function urlError(error: unknown, code: unknown): LoginError | null {
  if (code === "2fa_expired") return "twoFactorExpired";
  if (code === "rate_limited") return "rateLimited";
  const device = loginErrorForCode(code);
  if (device) return device;
  if (error === "AccessDenied") return "googleDenied";
  if (error === "CredentialsSignin") return "invalid";
  return error ? "unavailable" : null;
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [t, tApp, params] = await Promise.all([
    getTranslations("auth"),
    getTranslations("app"),
    searchParams,
  ]);
  const callbackUrl = typeof params.callbackUrl === "string" ? params.callbackUrl : undefined;
  if (params.code === "2fa_required") {
    redirect(`/login/2fa${callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`);
  }
  const error = urlError(params.error, params.code);

  return (
    <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-brand-700 text-lg font-semibold">{tApp("name")}</p>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">{t("title")}</h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">{t("subtitle")}</p>
      {error && (
        <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t(`errors.${error}`)}
        </p>
      )}
      <LoginTabs callbackUrl={callbackUrl} />
      {isGoogleEnabled() && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-slate-500 uppercase">
            <span className="h-px flex-1 bg-slate-200" />
            {t("or")}
            <span className="h-px flex-1 bg-slate-200" />
          </div>
          <GoogleButton callbackUrl={callbackUrl} />
        </>
      )}
    </div>
  );
}
