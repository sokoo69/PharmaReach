"use client";

import { SerwistProvider } from "@serwist/turbopack/react";
import { CloudOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { useOnline } from "@/lib/offline/hooks";
import { syncOffline } from "@/lib/offline/sync";
import { BottomNav } from "./bottom-nav";

/** Keeps IndexedDB fresh: on open (throttled) and whenever the device comes back online. */
function OfflineSync() {
  useEffect(() => {
    void syncOffline();
    const onOnline = () => void syncOffline({ force: true });
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
  return null;
}

function OfflineBanner() {
  const t = useTranslations("mpo");
  const online = useOnline();
  if (online) return null;
  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900"
    >
      <CloudOff className="size-4" aria-hidden />
      {t("offlineBanner")}
    </p>
  );
}

/**
 * MPO app frame: service worker registration (production only; a dev worker would serve stale
 * code), offline sync, header and the bottom tab bar.
 */
export function MpoShell({ appName, children }: { appName: string; children: ReactNode }) {
  return (
    <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
      <OfflineSync />
      <div className="flex min-h-dvh flex-col bg-slate-50">
        <header className="bg-brand-700 sticky top-0 z-20 pt-[env(safe-area-inset-top)] text-white">
          <div className="mx-auto flex h-14 max-w-lg items-center px-4">
            <span className="text-lg font-semibold">{appName}</span>
          </div>
          <OfflineBanner />
        </header>
        <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">
          {children}
        </main>
        <BottomNav />
      </div>
    </SerwistProvider>
  );
}
