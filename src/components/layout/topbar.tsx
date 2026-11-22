"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { toggleSidebar } from "@/store/ui-slice";
import { LocaleSwitcher } from "./locale-switcher";

export function Topbar() {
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
      <LocaleSwitcher />
    </header>
  );
}
