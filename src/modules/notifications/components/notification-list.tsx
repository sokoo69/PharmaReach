"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { LooseTranslator } from "@/lib/i18n/translator";
import { useMarkNotificationsReadMutation } from "../api";
import { linkOf, notificationText } from "../catalog";
import type { NotificationDto } from "../schema";

/** Which shell the list is shown in: decides where a notification leads. */
export type NotificationApp = "web" | "m";

/** Rows linking to the page the notification is about; opening one marks it as read. */
export function NotificationList({
  items,
  app,
  onOpen,
}: {
  items: readonly NotificationDto[];
  app: NotificationApp;
  onOpen?: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const [markRead] = useMarkNotificationsReadMutation();

  if (!items.length) {
    return (
      <p className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-slate-500">
        <Bell className="size-6 text-slate-300" aria-hidden />
        {t("notifications.empty")}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((n) => (
        <li key={n.id}>
          <Link
            href={linkOf(n.type, app, n.params)}
            onClick={() => {
              if (!n.readAt) void markRead({ ids: [n.id] });
              onOpen?.();
            }}
            className={cn(
              "flex gap-3 px-4 py-3 text-sm hover:bg-slate-50",
              n.readAt ? "text-slate-600" : "bg-brand-50/40 text-slate-900",
            )}
          >
            <span
              className={cn(
                "mt-1.5 size-2 shrink-0 rounded-full",
                n.readAt ? "bg-transparent" : "bg-brand-600",
              )}
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              <span className={cn("block break-words", !n.readAt && "font-medium")}>
                {!n.readAt && <span className="sr-only">{t("notifications.unreadMark")} </span>}
                {notificationText(t as unknown as LooseTranslator, locale, n.type, n.params)}
              </span>
              <time dateTime={n.createdAt} className="mt-0.5 block text-xs text-slate-500">
                {format.dateTime(new Date(n.createdAt), {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </time>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
