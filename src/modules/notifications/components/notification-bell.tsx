"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useListNotificationsQuery, useUnreadNotificationsQuery } from "../api";
import { FEED_PAGE, type NotificationApp } from "../catalog";
import { NotificationList } from "./notification-list";

const POLL_MS = 60_000;

/** Bell with the unread count (refreshed every minute and on focus) and the latest entries. */
export function NotificationBell({ app }: { app: NotificationApp }) {
  const t = useTranslations("notifications");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { data } = useUnreadNotificationsQuery(undefined, {
    pollingInterval: POLL_MS,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const latest = useListNotificationsQuery(
    { page: 1, pageSize: 8 },
    { skip: !open, refetchOnMountOrArgChange: true },
  );
  const unread = data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t("bell", { count: unread })}
        className={cn(
          "relative inline-flex size-10 items-center justify-center rounded-md focus-visible:outline-2",
          app === "m"
            ? "text-white hover:bg-white/10 focus-visible:outline-white"
            : "focus-visible:outline-brand-600 text-slate-700 hover:bg-slate-100",
        )}
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span
            className="absolute top-1 right-0.5 min-w-4.5 rounded-full bg-red-600 px-1 text-center text-[11px] leading-4.5 font-semibold text-white"
            aria-hidden
          >
            {unread > 99 ? t("many") : format.number(unread)}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-900 shadow-lg">
          <p className="border-b border-slate-100 px-4 py-3 font-semibold">{t("title")}</p>
          <div className="max-h-[60dvh] overflow-y-auto">
            {latest.isLoading ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">{tCommon("loading")}</p>
            ) : latest.isError ? (
              <p className="px-4 py-10 text-center text-sm text-red-700">{t("loadError")}</p>
            ) : (
              <NotificationList
                items={latest.data?.items ?? []}
                app={app}
                onOpen={() => setOpen(false)}
              />
            )}
          </div>
          <Link
            href={FEED_PAGE[app]}
            onClick={() => setOpen(false)}
            className="text-brand-700 block border-t border-slate-100 px-4 py-3 text-center text-sm font-medium hover:bg-slate-50"
          >
            {t("seeAll")}
          </Link>
        </div>
      )}
    </div>
  );
}
