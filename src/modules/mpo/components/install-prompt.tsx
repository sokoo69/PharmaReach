"use client";

import { Download, Share, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

/** Chromium's install event (not in the TS DOM lib). */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "pr-install-dismissed-at";
const DISMISS_DAYS = 14;

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Boolean(at) && Date.now() - at < DISMISS_DAYS * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}

const subscribeNone = () => () => undefined;
/** Running as an installed app (or already dismissed): nothing to offer. Client-only. */
function useHidden(): boolean {
  return useSyncExternalStore(
    subscribeNone,
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      dismissedRecently(),
    () => true,
  );
}
const useIos = () =>
  useSyncExternalStore(
    subscribeNone,
    () => /iphone|ipad|ipod/i.test(navigator.userAgent),
    () => false,
  );

/**
 * "Install the app" banner. Chromium/Android: uses the deferred beforeinstallprompt event.
 * iOS Safari has no such event, so it explains Share → Add to Home Screen instead.
 */
export function InstallPrompt() {
  const t = useTranslations("mpo");
  const hidden = useHidden();
  const ios = useIos();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep the browser's mini-infobar away; we show our own banner
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setClosed(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden || closed || (!deferred && !ios)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode: just hide for now */
    }
    setClosed(true);
  };
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    setClosed(true);
  };

  return (
    <section className="border-brand-100 bg-brand-50 flex items-start gap-3 rounded-lg border p-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="text-brand-700 font-semibold">{t("installTitle")}</p>
        <p className="mt-0.5 text-slate-700">
          {ios ? (
            <>
              {t("installIos")}{" "}
              <Share className="inline size-4 align-text-bottom" aria-label={t("share")} />
            </>
          ) : (
            t("installBody")
          )}
        </p>
        {deferred && (
          <Button size="sm" className="mt-2" onClick={install}>
            <Download className="size-4" aria-hidden />
            {t("install")}
          </Button>
        )}
      </div>
      <Button variant="ghost" size="icon" onClick={dismiss} aria-label={t("dismiss")}>
        <X className="size-4" aria-hidden />
      </Button>
    </section>
  );
}
