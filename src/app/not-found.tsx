import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("common"))("notFoundTitle") };
}

export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <SearchX className="size-10 text-slate-400" aria-hidden />
      <h1 className="text-xl font-semibold text-slate-900">{t("notFoundTitle")}</h1>
      <p className="max-w-sm text-sm text-slate-600">{t("notFoundBody")}</p>
      {/* A full load: src/proxy.ts sends everyone to the start page of their own app. */}
      <a
        href="/login"
        className="bg-brand-600 inline-flex h-12 items-center justify-center rounded-md px-5 font-medium text-white"
      >
        {t("home")}
      </a>
    </main>
  );
}
