import {
  BarChart3,
  Boxes,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  Network,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Store,
  Target,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Messages } from "@/lib/i18n/messages";

export type NavItem = { href: string; labelKey: keyof Messages["nav"]; icon: LucideIcon };

export const ADMIN_NAV: readonly NavItem[] = [
  { href: "/dashboard", labelKey: "dashboard", icon: LayoutDashboard },
  { href: "/org", labelKey: "org", icon: Network },
  { href: "/doctors", labelKey: "doctors", icon: Stethoscope },
  { href: "/pharmacies", labelKey: "pharmacies", icon: Store },
  { href: "/products", labelKey: "products", icon: Package },
  { href: "/tour-plans", labelKey: "tourPlans", icon: CalendarDays },
  { href: "/dcr", labelKey: "dcr", icon: ClipboardList },
  { href: "/samples", labelKey: "samples", icon: FlaskConical },
  { href: "/orders", labelKey: "orders", icon: ShoppingCart },
  { href: "/inventory", labelKey: "inventory", icon: Boxes },
  { href: "/targets", labelKey: "targets", icon: Target },
  { href: "/expenses", labelKey: "expenses", icon: Receipt },
  { href: "/reports", labelKey: "reports", icon: BarChart3 },
  { href: "/users", labelKey: "users", icon: Users },
  { href: "/roles", labelKey: "roles", icon: ShieldCheck },
  { href: "/settings", labelKey: "settings", icon: Settings },
];
