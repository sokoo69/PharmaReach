import {
  Activity,
  Bell,
  CalendarCheck,
  Undo2,
  Wallet,
  BarChart3,
  Building2,
  History,
  KeyRound,
  Boxes,
  CalendarDays,
  ClipboardList,
  CreditCard,
  FlaskConical,
  Landmark,
  LayoutDashboard,
  Megaphone,
  Network,
  Package,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Stethoscope,
  Store,
  Target,
  Truck,
  Users,
  Warehouse,
  type LucideIcon,
  Radio,
  Map as MapIcon,
  MapPinOff,
  Trophy,
} from "lucide-react";
import type { Messages } from "@/lib/i18n/messages";
import { PERMS, type Permission } from "@/lib/permissions";

export type NavItem = {
  href: string;
  labelKey: keyof Messages["nav"];
  icon: LucideIcon;
  /** Hidden unless the user has this permission (a list: all of them). */
  permission?: Permission | readonly Permission[];
};

export const ADMIN_NAV: readonly NavItem[] = [
  { href: "/dashboard", labelKey: "dashboard", icon: LayoutDashboard },
  { href: "/live", labelKey: "live", icon: Radio, permission: PERMS.report.read },
  { href: "/overview", labelKey: "overview", icon: MapIcon, permission: PERMS.report.read },
  {
    href: "/marketing",
    labelKey: "marketing",
    icon: Megaphone,
    permission: [PERMS.product.read, PERMS.sample.read, PERMS.org.national],
  },
  {
    href: "/accounts",
    labelKey: "accounts",
    icon: Landmark,
    permission: [
      PERMS.expense.read,
      PERMS.incentive.read,
      PERMS.attendance.read,
      PERMS.org.national,
    ],
  },
  { href: "/org", labelKey: "org", icon: Network, permission: PERMS.org.read },
  { href: "/doctors", labelKey: "doctors", icon: Stethoscope, permission: PERMS.doctor.read },
  { href: "/pharmacies", labelKey: "pharmacies", icon: Store, permission: PERMS.pharmacy.read },
  { href: "/products", labelKey: "products", icon: Package, permission: PERMS.product.read },
  {
    href: "/tour-plans",
    labelKey: "tourPlans",
    icon: CalendarDays,
    permission: PERMS.tourplan.read,
  },
  { href: "/dcr", labelKey: "dcr", icon: ClipboardList, permission: PERMS.dcr.read },
  {
    href: "/dcr/flagged",
    labelKey: "flaggedVisits",
    icon: MapPinOff,
    permission: PERMS.dcr.review,
  },
  { href: "/samples", labelKey: "samples", icon: FlaskConical, permission: PERMS.sample.read },
  {
    href: "/samples/review",
    labelKey: "sampleReview",
    icon: ShieldAlert,
    permission: PERMS.sample.reconcile,
  },
  { href: "/orders", labelKey: "orders", icon: ShoppingCart, permission: PERMS.order.read },
  { href: "/returns", labelKey: "returns", icon: Undo2, permission: PERMS.return.read },
  { href: "/dues", labelKey: "dues", icon: Wallet, permission: PERMS.payment.read },
  { href: "/inventory", labelKey: "inventory", icon: Boxes, permission: PERMS.inventory.read },
  { href: "/depots", labelKey: "depots", icon: Warehouse, permission: PERMS.depot.read },
  {
    href: "/distributors",
    labelKey: "distributors",
    icon: Truck,
    permission: PERMS.distributor.read,
  },
  {
    href: "/attendance",
    labelKey: "attendance",
    icon: CalendarCheck,
    permission: PERMS.attendance.read,
  },
  { href: "/targets", labelKey: "targets", icon: Target, permission: PERMS.target.read },
  { href: "/incentives", labelKey: "incentives", icon: Trophy, permission: PERMS.incentive.read },
  { href: "/expenses", labelKey: "expenses", icon: Receipt, permission: PERMS.expense.read },
  { href: "/reports", labelKey: "reports", icon: BarChart3, permission: PERMS.report.read },
  { href: "/users", labelKey: "users", icon: Users, permission: PERMS.user.read },
  { href: "/devices", labelKey: "devices", icon: Smartphone, permission: PERMS.user.update },
  { href: "/roles", labelKey: "roles", icon: ShieldCheck, permission: PERMS.role.read },
  { href: "/audit", labelKey: "audit", icon: History, permission: PERMS.audit.read },
  {
    href: "/subscription",
    labelKey: "subscription",
    icon: CreditCard,
    permission: PERMS.billing.manage,
  },
  { href: "/settings", labelKey: "settings", icon: Settings },
];

/** Platform owner (User.isSuperAdmin) navigation. */
export const SUPER_NAV: readonly NavItem[] = [
  { href: "/super/tenants", labelKey: "tenants", icon: Building2 },
  { href: "/super/plans", labelKey: "plans", icon: CreditCard },
  { href: "/super/revenue", labelKey: "revenue", icon: BarChart3 },
  { href: "/super/health", labelKey: "health", icon: Activity },
  { href: "/settings/security", labelKey: "security", icon: KeyRound },
];

/** Distributor portal. */
export const PORTAL_NAV: readonly NavItem[] = [
  { href: "/portal", labelKey: "portalOrders", icon: Truck },
  { href: "/portal/stock", labelKey: "portalStock", icon: Boxes },
  { href: "/portal/dues", labelKey: "dues", icon: Wallet },
  { href: "/portal/notifications", labelKey: "notifications", icon: Bell },
  { href: "/settings/security", labelKey: "security", icon: KeyRound },
];

export const NAVS = { admin: ADMIN_NAV, super: SUPER_NAV, portal: PORTAL_NAV } as const;
