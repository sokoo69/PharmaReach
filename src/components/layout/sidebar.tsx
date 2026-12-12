"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { closeSidebar } from "@/store/ui-slice";
import { NAVS } from "./nav-items";

export function Sidebar({
  nav = "admin",
  permissions,
}: {
  nav?: keyof typeof NAVS;
  permissions: readonly string[];
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const open = useAppSelector((s) => s.ui.sidebarOpen);
  const dispatch = useAppDispatch();

  // Close the mobile drawer after navigating.
  useEffect(() => {
    dispatch(closeSidebar());
  }, [pathname, dispatch]);

  const visible = NAVS[nav].filter(
    (item) => !item.permission || [item.permission].flat().every((p) => permissions.includes(p)),
  );
  // Most specific match wins, so /samples is not also highlighted on /samples/review.
  const activeHref = visible
    .map((i) => i.href)
    .filter((h) => pathname === h || pathname.startsWith(`${h}/`))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 md:hidden"
          aria-hidden
          onClick={() => dispatch(closeSidebar())}
        />
      )}
      <aside
        id="admin-sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform",
          "md:sticky md:top-0 md:h-dvh md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <Link href="/dashboard" className="text-brand-700 text-lg font-semibold">
            {t("app.name")}
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => dispatch(closeSidebar())}
            aria-label={t("nav.closeMenu")}
          >
            <X className="size-5" aria-hidden />
          </Button>
        </div>
        <nav aria-label={t("nav.main")} className="flex-1 overflow-y-auto p-2">
          <ul className="flex flex-col gap-0.5">
            {visible.map(({ href, labelKey, icon: Icon }) => {
              const active = href === activeHref;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-brand-50 text-brand-700"
                        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {t(`nav.${labelKey}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}
