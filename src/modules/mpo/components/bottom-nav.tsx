"use client";

import {
  ClipboardCheck,
  Home,
  Menu,
  ShoppingCart,
  CalendarDays,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";

type Tab = { href: string; key: "home" | "plan" | "visit" | "orders" | "more"; icon: LucideIcon };

export const MPO_TABS: readonly Tab[] = [
  { href: "/m", key: "home", icon: Home },
  { href: "/m/plan", key: "plan", icon: CalendarDays },
  { href: "/m/visit", key: "visit", icon: ClipboardCheck },
  { href: "/m/orders", key: "orders", icon: ShoppingCart },
  { href: "/m/more", key: "more", icon: Menu },
];

/** Fixed bottom tab bar. Visit (the main field action) is raised in the middle. */
export function BottomNav() {
  const t = useTranslations("mpo.tabs");
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/m" ? pathname === "/m" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {MPO_TABS.map(({ href, key, icon: Icon }) => {
          const active = isActive(href);
          const primary = key === "visit";
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium",
                  active ? "text-brand-700" : "text-slate-500",
                )}
              >
                <span
                  className={cn(
                    "grid place-items-center rounded-full",
                    primary
                      ? "bg-brand-600 -mt-5 size-12 text-white shadow-md ring-4 ring-white"
                      : "size-7",
                    primary && active && "bg-brand-700",
                  )}
                >
                  <Icon className={primary ? "size-6" : "size-5"} aria-hidden />
                </span>
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
