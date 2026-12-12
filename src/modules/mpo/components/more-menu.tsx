"use client";

import {
  BarChart3,
  CalendarDays,
  ChevronRight,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  Stethoscope,
  CalendarCheck,
  Store,
  Undo2,
  Trophy,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { LogoutButton } from "@/modules/auth/components/logout-button";
import { SyncStatus } from "./sync-status";

const ITEMS = {
  doctors: { href: "/doctors", icon: Stethoscope },
  pharmacies: { href: "/pharmacies", icon: Store },
  plans: { href: "/tour-plans", icon: CalendarDays },
  deviation: { href: "/tour-plans/deviation", icon: BarChart3 },
  daily: { href: "/dcr/daily", icon: FileText },
  samples: { href: "/m/samples", icon: FlaskConical },
  returns: { href: "/m/returns", icon: Undo2 },
  leave: { href: "/m/leave", icon: CalendarCheck },
  expense: { href: "/m/expense", icon: Wallet },
  incentive: { href: "/m/incentive", icon: Trophy },
  security: { href: "/settings/security", icon: KeyRound },
  web: { href: "/dashboard?web=1", icon: LayoutDashboard },
} as const satisfies Record<string, { href: string; icon: LucideIcon }>;

export type MoreItem = keyof typeof ITEMS;

/**
 * Everything that does not fit the bottom bar. The server picks the items by permission and passes
 * their names only: icons cannot cross from a server to a client component.
 */
export function MoreMenu({ items }: { items: readonly MoreItem[] }) {
  const t = useTranslations("mpo.more");
  return (
    <div className="flex flex-col gap-4">
      <SyncStatus />
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {items.map((key) => {
          const { href, icon: Icon } = ITEMS[key];
          return (
            <li key={key}>
              <Link href={href} className="flex min-h-14 items-center gap-3 px-4 text-slate-900">
                <Icon className="size-5 text-slate-400" aria-hidden />
                <span className="flex-1 font-medium">{t(key)}</span>
                <ChevronRight className="size-4 text-slate-400" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
        <span className="font-medium text-slate-900">{t("language")}</span>
        <LocaleSwitcher />
      </div>
      <LogoutButton size="lg" className="w-full" />
    </div>
  );
}
