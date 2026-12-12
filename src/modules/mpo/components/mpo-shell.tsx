"use client";

import { SerwistProvider } from "@serwist/turbopack/react";
import { CloudOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { useOnline } from "@/lib/offline/hooks";
import { flush, setOnApplied, watchCounts } from "@/lib/offline/engine";
import { syncOffline } from "@/lib/offline/sync";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";
import { baseApi } from "@/store/api";
import { useAppDispatch } from "@/store/hooks";
import { SyncChip } from "./sync-chip";
import { BottomNav } from "./bottom-nav";

/**
 * Keeps the phone in step: pulls master data (throttled) and pushes queued writes, on open,
 * when the signal returns and when the app comes back to the foreground.
 */
function OfflineSync({ userId }: { userId: string }) {
  const dispatch = useAppDispatch();
  useEffect(() => {
    // Applied writes change server lists: refetch them.
    setOnApplied(() => {
      dispatch(baseApi.util.invalidateTags(["Dcr", "TourPlan", "Order"]));
      // A visit moves the starting point of today's route (and the sample stock).
      void syncOffline({ maxAgeMs: 60_000 });
    });
    const stopCounts = watchCounts(userId);
    const push = () => void flush(userId);
    void syncOffline();
    push();
    const onOnline = () => {
      void syncOffline({ force: true });
      push();
    };
    const onVisible = () => document.visibilityState === "visible" && push();
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopCounts();
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, dispatch]);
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
export function MpoShell({
  appName,
  userId,
  bell,
  children,
}: {
  appName: string;
  /** Signed-in user: only their queued writes are sent. */
  userId: string;
  bell: boolean;
  children: ReactNode;
}) {
  return (
    <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
      <OfflineSync userId={userId} />
      <div className="flex min-h-dvh flex-col bg-slate-50">
        <header className="bg-brand-700 sticky top-0 z-20 pt-[env(safe-area-inset-top)] text-white">
          <div className="mx-auto flex h-14 max-w-lg items-center px-4">
            <span className="flex-1 text-lg font-semibold">{appName}</span>
            <SyncChip />
            {bell && <NotificationBell app="m" />}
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
