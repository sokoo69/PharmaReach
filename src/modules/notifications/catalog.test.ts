import { describe, expect, it } from "vitest";
import { translatorFor } from "@/lib/i18n/translator";
import {
  channelsFor,
  DEFAULT_CHANNELS,
  linkOf,
  notificationText,
  TYPES,
  type NotificationType,
} from "./catalog";

const params = {
  name: "Rahim",
  month: "2026-12",
  day: "2026-12-05",
  from: "2026-12-05",
  to: "2026-12-07",
  days: 3,
  total: "1250.00",
  amount: "300.00",
  orderNo: "261205-ABCDEF",
  claimNo: "R-261205-ABCDEF",
  pharmacy: "Lazz Pharma",
  depot: "Dhaka",
  doctor: "Dr. Karim",
  qty: 12,
  count: 2,
  plans: 1,
  leaves: 2,
  expenses: 0,
  counts: 4,
  place: "Dr. Karim",
  note: "Nobody came",
};

describe("notification catalog", () => {
  it.each(["en", "bn"])("every type has a complete sentence in %s", (locale) => {
    const t = translatorFor(locale);
    for (const type of Object.keys(TYPES) as NotificationType[]) {
      const text = notificationText(t, locale, type, params);
      // A missing key renders as the key itself; a missing param leaves its placeholder.
      expect(text, type).not.toContain("notifications.types");
      expect(text, type).not.toMatch(/[{}]/);
    }
  });

  it("writes months and days in the reader's language", () => {
    const en = notificationText(translatorFor("en"), "en", "tourplan.approved", params);
    const bn = notificationText(translatorFor("bn"), "bn", "tourplan.approved", params);
    expect(en).toContain("December 2026");
    expect(bn).toContain("ডিসেম্বর");
  });

  it("falls back for a type this version does not know", () => {
    expect(notificationText(translatorFor("en"), "en", "gone.type", {})).toBe("New notification");
    expect(linkOf("gone.type", "m")).toBe("/m/notifications");
  });

  it("opens the MPO app page for field users when there is one", () => {
    expect(linkOf("order.delivered", "m")).toBe("/m/orders");
    expect(linkOf("order.delivered", "web")).toBe("/orders");
    expect(linkOf("order.created", "m")).toBe("/orders");
  });

  it("opens the first page with something waiting for the approval reminder", () => {
    expect(linkOf("reminder.approvals", "web", { plans: 0, expenses: 3 })).toBe("/expenses");
    expect(linkOf("reminder.approvals", "web", { counts: 1 })).toBe("/samples/review");
  });

  it("uses the saved preference, else the default", () => {
    const off = { category: "ORDER", inApp: false, email: false, sms: true };
    expect(channelsFor("ORDER", [off])).toEqual({ inApp: false, email: false, sms: true });
    expect(channelsFor("ALERT", [off])).toEqual(DEFAULT_CHANNELS.ALERT);
  });
});

it("shows amounts, numbers and months in the reader's numerals", () => {
  const paid = (l: string) =>
    notificationText(translatorFor(l), l, "incentive.paid", {
      month: "2027-01",
      total: "125000.00",
    });
  expect(paid("bn")).toContain("জানুয়ারি ২০২৭");
  expect(paid("bn")).toContain("৳১,২৫,০০০.০০");
  expect(paid("bn-u-nu-latn")).toContain("জানুয়ারি 2027");
  expect(paid("bn-u-nu-latn")).toContain("৳1,25,000.00");
  expect(paid("en")).toContain("January 2027");
  const off = notificationText(translatorFor("bn"), "bn", "sample.stock_mismatch", {
    name: "রহিম",
    month: "2026-12",
    qty: 12,
  });
  expect(off).toContain("১২");
});
