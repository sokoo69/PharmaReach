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

type Item = { href: string; key: string; icon: LucideIcon };

/** Everything that does not fit the bottom bar. Items are pre-filtered by permission on the server. */
export function MoreMenu({ items }: { items: readonly Item[] }) {
  const t = useTranslations("mpo.more");
  return (
    <div className="flex flex-col gap-4">
      <SyncStatus />
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {items.map(({ href, key, icon: Icon }) => (
          <li key={key}>
            <Link href={href} className="flex min-h-14 items-center gap-3 px-4 text-slate-900">
              <Icon className="size-5 text-slate-400" aria-hidden />
              <span className="flex-1 font-medium">{t(key as "doctors")}</span>
              <ChevronRight className="size-4 text-slate-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
        <span className="font-medium text-slate-900">{t("language")}</span>
        <LocaleSwitcher />
      </div>
      <LogoutButton size="lg" className="w-full" />
    </div>
  );
}

export const MORE_ITEMS = {
  doctors: { href: "/doctors", key: "doctors", icon: Stethoscope },
  pharmacies: { href: "/pharmacies", key: "pharmacies", icon: Store },
  plans: { href: "/tour-plans", key: "plans", icon: CalendarDays },
  deviation: { href: "/tour-plans/deviation", key: "deviation", icon: BarChart3 },
  daily: { href: "/dcr/daily", key: "daily", icon: FileText },
  samples: { href: "/m/samples", key: "samples", icon: FlaskConical },
  returns: { href: "/m/returns", key: "returns", icon: Undo2 },
  leave: { href: "/m/leave", key: "leave", icon: CalendarCheck },
  expense: { href: "/m/expense", key: "expense", icon: Wallet },
  incentive: { href: "/m/incentive", key: "incentive", icon: Trophy },
  security: { href: "/settings/security", key: "security", icon: KeyRound },
  web: { href: "/dashboard?web=1", key: "web", icon: LayoutDashboard },
} as const satisfies Record<string, Item>;
