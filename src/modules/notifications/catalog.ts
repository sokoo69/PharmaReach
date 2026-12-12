/**
 * Every notification type: its category (what the user can switch on and off) and where it leads.
 * Text is `notifications.types.<type>` with the stored params, rendered when shown or sent, so it
 * follows the reader's language. Client-safe: no server imports.
 */
import { toLocale } from "@/lib/i18n/config";
import type { LooseTranslator } from "@/lib/i18n/translator";

export const CATEGORIES = ["APPROVAL", "DECISION", "ORDER", "ALERT", "REMINDER"] as const;
export type Category = (typeof CATEGORIES)[number];

export type Channels = { inApp: boolean; email: boolean; sms: boolean };

/**
 * Before the user changes anything. Single requests stay in the app (a manager gets dozens a day);
 * alerts and the daily reminders also go by email. SMS costs money per message: opt-in only.
 */
export const DEFAULT_CHANNELS: Record<Category, Channels> = {
  APPROVAL: { inApp: true, email: false, sms: false },
  DECISION: { inApp: true, email: false, sms: false },
  ORDER: { inApp: true, email: false, sms: false },
  ALERT: { inApp: true, email: true, sms: false },
  REMINDER: { inApp: true, email: true, sms: false },
};

/** `m`: the page in the MPO app, when the recipient may be a field user. */
type Def = {
  category: Category;
  web: string | ((params: NotificationParams) => string);
  m?: string;
};

const PLAN = { web: "/tour-plans", m: "/m/plan" };
const EXPENSE = { web: "/expenses", m: "/m/expense" };
const LEAVE = { web: "/attendance", m: "/m/leave" };
const COUNT = { web: "/samples", m: "/m/samples" };
const RETURN = { web: "/returns", m: "/m/returns" };
const INCENTIVE = { web: "/incentives", m: "/m/incentive" };
const ORDER = { web: "/orders", m: "/m/orders" };

export const TYPES = {
  "tourplan.submitted": { category: "APPROVAL", web: "/tour-plans" },
  "expense.submitted": { category: "APPROVAL", web: "/expenses" },
  "leave.requested": { category: "APPROVAL", web: "/attendance" },
  "sample_count.submitted": { category: "APPROVAL", web: "/samples/review" },
  "return.created": { category: "APPROVAL", web: "/returns" },
  "incentive.proposed": { category: "APPROVAL", web: "/incentives" },
  "incentive.disputed": { category: "APPROVAL", web: "/incentives" },
  "order.credit_hold": { category: "APPROVAL", web: "/orders" },
  "device.requested": { category: "APPROVAL", web: "/devices" },

  "tourplan.approved": { category: "DECISION", ...PLAN },
  "tourplan.rejected": { category: "DECISION", ...PLAN },
  "expense.approved": { category: "DECISION", ...EXPENSE },
  "expense.rejected": { category: "DECISION", ...EXPENSE },
  "expense.reimbursed": { category: "DECISION", ...EXPENSE },
  "leave.approved": { category: "DECISION", ...LEAVE },
  "leave.rejected": { category: "DECISION", ...LEAVE },
  "sample_count.approved": { category: "DECISION", ...COUNT },
  "sample_count.rejected": { category: "DECISION", ...COUNT },
  "return.approved": { category: "DECISION", ...RETURN },
  "return.rejected": { category: "DECISION", ...RETURN },
  "incentive.approved": { category: "DECISION", ...INCENTIVE },
  "incentive.rejected": { category: "DECISION", ...INCENTIVE },
  "incentive.dispute_resolved": { category: "DECISION", ...INCENTIVE },
  "incentive.dispute_rejected": { category: "DECISION", ...INCENTIVE },
  "incentive.paid": { category: "DECISION", ...INCENTIVE },

  "visit.fake": { category: "DECISION", web: "/dcr", m: "/m" },
  "visit.cleared": { category: "DECISION", web: "/dcr", m: "/m" },

  "order.created": { category: "ORDER", web: "/orders" },
  "order.approved": { category: "ORDER", ...ORDER },
  "order.rejected": { category: "ORDER", ...ORDER },
  "order.dispatched": { category: "ORDER", ...ORDER },
  "order.delivered": { category: "ORDER", ...ORDER },

  "delivery.assigned": { category: "ORDER", web: "/portal" },

  "stock.raised": { category: "ALERT", web: "/inventory" },
  "sample.doctor_excess": { category: "ALERT", web: "/samples/review" },
  "sample.stock_mismatch": { category: "ALERT", web: "/samples/review" },

  "visit.flagged": { category: "ALERT", web: "/dcr/flagged" },

  "reminder.doctor_birthday": { category: "REMINDER", web: "/dashboard", m: "/m" },
  "reminder.doctor_anniversary": { category: "REMINDER", web: "/dashboard", m: "/m" },
  "reminder.plan_missing": { category: "REMINDER", ...PLAN },
  // To the first page that has something waiting.
  "reminder.approvals": {
    category: "REMINDER",
    web: (p) =>
      p.plans
        ? "/tour-plans"
        : p.leaves
          ? "/attendance"
          : p.expenses
            ? "/expenses"
            : "/samples/review",
  },
} as const satisfies Record<string, Def>;

export type NotificationType = keyof typeof TYPES;
export type NotificationParams = Record<string, string | number>;

const defs: Record<string, Def | undefined> = TYPES;
export const isNotificationType = (v: string): v is NotificationType => v in TYPES;
export const categoryOf = (type: NotificationType): Category => TYPES[type].category;

/** The three shells: company screens, MPO app, distributor portal. */
export type NotificationApp = "web" | "m" | "portal";
export const FEED_PAGE: Record<NotificationApp, string> = {
  web: "/notifications",
  m: "/m/notifications",
  portal: "/portal/notifications",
};

/** Page to open. Field users go to the /m page when there is one; distributors have one page. */
export function linkOf(
  type: string,
  app: NotificationApp,
  params: NotificationParams = {},
): string {
  const def = defs[type];
  if (!def) return FEED_PAGE[app];
  if (app === "portal") return "/portal";
  if (app === "m" && def.m) return def.m;
  return typeof def.web === "function" ? def.web(params) : def.web;
}

const MONTH = /^\d{4}-\d{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^\d+\.\d{2}$/;
/**
 * "2026-12" → "December 2026", "2026-12-05" → "5 Dec 2026", "1250.00" → "1,250.00", in the
 * reader's language and numerals. Numbers are formatted by the message; anything else is kept.
 */
function display(t: LooseTranslator, locale: string, value: string | number): string | number {
  if (typeof value === "number") return value;
  if (MONEY.test(value))
    return new Intl.NumberFormat(locale, { minimumFractionDigits: 2 }).format(Number(value));
  if (MONTH.test(value)) {
    const year = new Intl.NumberFormat(locale, { useGrouping: false }).format(+value.slice(0, 4));
    return `${t(`common.monthNames.${Number(value.slice(5))}`)} ${year}`;
  }
  if (!DAY.test(value)) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

/** One sentence. `t` is a translator from the message root (server or client). */
export function notificationText(
  t: LooseTranslator,
  locale: string,
  type: string,
  params: NotificationParams,
): string {
  if (!isNotificationType(type)) return t("notifications.unknown");
  const values = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, display(t, toLocale(locale), v)]),
  );
  return t(`notifications.types.${type}`, values);
}

/** The user's choice for a category, or the default. */
export function channelsFor(
  category: Category,
  prefs: readonly ({ category: string } & Channels)[],
): Channels {
  const p = prefs.find((x) => x.category === category);
  return p ? { inApp: p.inApp, email: p.email, sms: p.sms } : DEFAULT_CHANNELS[category];
}
