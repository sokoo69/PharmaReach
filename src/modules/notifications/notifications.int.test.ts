/**
 * Notifications against the real database and Redis (npm run test:int). Headlines: only the right
 * people get one, never the actor; preferences decide the channels; email goes through the queue
 * and records its outcome; nobody can read or mark someone else's.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/api";
import { db, unscopedDb } from "@/lib/db";
import { notificationsQueue } from "@/lib/queue";
import { runWithTenant } from "@/lib/tenant-context";
import { processDelivery, sweepDeliveries } from "./delivery";
import { notify } from "./notify";
import { listNotifications, markRead, savePreferences, unreadCount } from "./service";

const sent: { to: string; subject: string; text: string }[] = [];
let emailFails = false;
vi.mock("@/lib/email", () => ({
  getEmailProvider: () => ({
    name: "test",
    send: async (m: { to: string; subject: string; text: string }) => {
      if (emailFails) throw new Error("gateway down");
      sent.push(m);
    },
  }),
}));

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const stamp = Date.now();
let tenantId = "";
let a: SessionUser, b: SessionUser;
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const page = { page: 1, pageSize: 20, unread: false };

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Notify test", slug: `notify-${stamp}` },
    })
  ).id;
  const person = async (name: string, locale: string) => {
    const u = await unscopedDb.user.create({
      data: { tenantId, name, locale, email: `${name}-${stamp}@example.test` },
    });
    return { id: u.id, name, tenantId, permissions: [] } as unknown as SessionUser;
  };
  a = await person("anna", "en");
  b = await person("bela", "bn");
});

beforeEach(async () => {
  sent.length = 0;
  emailFails = false;
  await inTenant(async () => {
    await db.notification.deleteMany({});
    await db.notificationPreference.deleteMany({});
  });
});

afterAll(async () => {
  await unscopedDb.notification.deleteMany({ where: { tenantId } });
  await unscopedDb.notificationPreference.deleteMany({ where: { tenantId } });
  await unscopedDb.auditLog.deleteMany({ where: { tenantId } });
  await unscopedDb.user.deleteMany({ where: { tenantId } });
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
  await notificationsQueue().close();
  await unscopedDb.$disconnect();
});

const order = (extra: object = {}) =>
  notify({
    type: "order.created",
    to: [a.id, b.id, b.id, null],
    params: { orderNo: "261212-AAAAAA", pharmacy: "Lazz", total: "10.00" },
    ...extra,
  });
const stockAlert = (dedupeKey?: string) =>
  notify({ type: "stock.raised", to: [a.id], params: { count: 2, depot: "Dhaka" }, dedupeKey });
const deliveries = () => inTenant(() => db.notificationDelivery.findMany({}));

describe("notify", () => {
  it("tells each recipient once and never the person who did it", async () => {
    await inTenant(() => order({ actorId: a.id }));
    expect((await inTenant(() => listNotifications(a, page))).total).toBe(0);
    const mine = await inTenant(() => listNotifications(b, page));
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({ type: "order.created", readAt: null });
    expect(await deliveries()).toHaveLength(0); // ORDER is in-app only by default
  });

  it("does not fail the caller when the lookup of recipients fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      inTenant(() => order({ to: () => Promise.reject(new Error("boom")) })),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("stores and sends a deduplicated notification only once", async () => {
    await inTenant(() => stockAlert("k1"));
    await inTenant(() => stockAlert("k1"));
    expect((await inTenant(() => listNotifications(a, page))).total).toBe(1);
    expect(await deliveries()).toHaveLength(1);
  });

  it("skips people who are no longer active", async () => {
    await unscopedDb.user.update({ where: { id: b.id }, data: { status: "DISABLED" } });
    await inTenant(() => order());
    await unscopedDb.user.update({ where: { id: b.id }, data: { status: "ACTIVE" } });
    expect(await inTenant(() => unreadCount(b))).toBe(0);
    expect(await inTenant(() => unreadCount(a))).toBe(1);
  });
});

describe("preferences", () => {
  it("decide the channels: email without app entry, or nothing at all", async () => {
    const pref = (inApp: boolean, email: boolean) =>
      inTenant(() =>
        savePreferences(a, { preferences: [{ category: "ALERT", inApp, email, sms: true }] }, meta),
      );
    await pref(false, true);
    await inTenant(() => stockAlert());
    expect(await inTenant(() => unreadCount(a))).toBe(0);
    // No phone on the profile, so SMS is not tried although it is switched on.
    expect((await deliveries()).map((d) => d.channel)).toEqual(["EMAIL"]);

    await inTenant(() => db.notification.deleteMany({}));
    await unscopedDb.notificationPreference.updateMany({
      where: { tenantId },
      data: { inApp: false, email: false, sms: false },
    });
    await inTenant(() => stockAlert());
    expect(await inTenant(() => db.notification.count({}))).toBe(0);
  });
});

describe("delivery", () => {
  it("sends the email in the reader's language and records it, once", async () => {
    await inTenant(() =>
      notify({ type: "stock.raised", to: [b.id], params: { count: 2, depot: "Dhaka" } }),
    );
    const [d] = await deliveries();
    await processDelivery({ deliveryId: d.id, tenantId }, false);
    await processDelivery({ deliveryId: d.id, tenantId }, false);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(`bela-${stamp}@example.test`);
    expect(sent[0].subject).toContain("স্টক সতর্কতা");
    expect((await deliveries())[0]).toMatchObject({ status: "SENT", attempts: 1, lastError: null });
  });

  it("stays queued while retries remain, then is FAILED with the reason", async () => {
    await inTenant(() => stockAlert());
    const [d] = await deliveries();
    emailFails = true;
    await expect(processDelivery({ deliveryId: d.id, tenantId }, false)).rejects.toThrow();
    expect((await deliveries())[0].status).toBe("QUEUED");
    await expect(processDelivery({ deliveryId: d.id, tenantId }, true)).rejects.toThrow();
    expect((await deliveries())[0]).toMatchObject({
      status: "FAILED",
      attempts: 2,
      lastError: "gateway down",
    });
  });

  it("the sweep queues deliveries that never reached Redis", async () => {
    await inTenant(() => stockAlert());
    const [d] = await deliveries();
    await (await notificationsQueue().getJob(d.id))?.remove();
    await inTenant(() =>
      db.notificationDelivery.updateMany({
        where: { id: d.id },
        data: { createdAt: new Date(Date.now() - 11 * 60_000) },
      }),
    );
    await sweepDeliveries();
    const job = await notificationsQueue().getJob(d.id);
    expect(job?.data).toEqual({ deliveryId: d.id, tenantId });
    await job?.remove();
  });
});

describe("reading", () => {
  it("only touches the user's own notifications", async () => {
    await inTenant(() => order());
    const [theirs] = (await inTenant(() => listNotifications(b, page))).items;
    await inTenant(() => markRead(a, { ids: [theirs.id] }, meta));
    expect(await inTenant(() => unreadCount(b))).toBe(1);
    expect(await inTenant(() => markRead(b, { ids: [theirs.id] }, meta))).toEqual({ unread: 0 });
    expect(await inTenant(() => unreadCount(a))).toBe(1);
    expect(await inTenant(() => markRead(a, { all: true }, meta))).toEqual({ unread: 0 });
  });
});
