"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { LogoutButton } from "@/modules/auth/components/logout-button";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { toggleSidebar } from "@/store/ui-slice";
import { LocaleSwitcher } from "./locale-switcher";

export function Topbar({
  userLabel,
  bell = false,
}: {
  userLabel?: string | null;
  /** Company users with notification:read (platform admins have no notifications). */
  bell?: boolean;
}) {
  const t = useTranslations("nav");
  const open = useAppSelector((s) => s.ui.sidebarOpen);
  const dispatch = useAppDispatch();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => dispatch(toggleSidebar())}
        aria-label={t("openMenu")}
        aria-controls="admin-sidebar"
        aria-expanded={open}
      >
        <Menu className="size-5" aria-hidden />
      </Button>
      <div className="flex-1" />
      {bell && <NotificationBell app="web" />}
      <LocaleSwitcher />
      {userLabel && (
        <span className="hidden max-w-48 truncate text-sm text-slate-600 sm:inline">
          {userLabel}
        </span>
      )}
      <LogoutButton />
    </header>
  );
}
