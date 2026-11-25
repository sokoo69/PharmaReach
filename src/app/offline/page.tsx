import { WifiOff } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RetryButton } from "@/modules/mpo/components/retry-button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo"))("offlineTitle") };
}

/**
 * Fallback the service worker shows for a page that is not cached while offline. Precached, so it
 * needs no session and no data. Saved doctors, products and today's plan stay usable in the app.
 */
export default async function OfflinePage() {
  const t = await getTranslations("mpo");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <WifiOff className="size-10 text-slate-400" aria-hidden />
      <h1 className="text-xl font-semibold text-slate-900">{t("offlineTitle")}</h1>
      <p className="max-w-sm text-sm text-slate-600">{t("offlineBody")}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <a
          href="/m"
          className="bg-brand-600 inline-flex h-12 items-center justify-center rounded-md px-5 font-medium text-white"
        >
          {t("openSaved")}
        </a>
        <RetryButton />
      </div>
    </main>
  );
}
