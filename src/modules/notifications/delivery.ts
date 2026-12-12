/** Worker side: sends one email or SMS, and re-queues deliveries that never reached Redis. */
import { db, unscopedDb } from "@/lib/db";
import { getEmailProvider } from "@/lib/email";
import { translatorFor } from "@/lib/i18n/translator";
import { notificationsQueue, type NotificationJobData } from "@/lib/queue";
import { getSmsProvider } from "@/lib/sms";
import { runWithTenant } from "@/lib/tenant-context";
import { linkOf, notificationText, type NotificationApp, type NotificationParams } from "./catalog";

/** `last`: no retry follows, so a failure is final. */
export function processDelivery(data: NotificationJobData, last: boolean): Promise<void> {
  return runWithTenant(data.tenantId, () => deliver(data.deliveryId, last));
}

/** Which of the three apps the person uses, from their system role. */
async function appOf(userId: string): Promise<NotificationApp> {
  const roles = await db.userRole.findMany({
    where: { userId, role: { key: { in: ["MPO", "DISTRIBUTOR"] } } },
    select: { role: { select: { key: true } } },
  });
  const keys = roles.map((r) => r.role.key);
  return keys.includes("MPO") ? "m" : keys.includes("DISTRIBUTOR") ? "portal" : "web";
}

async function deliver(id: string, last: boolean): Promise<void> {
  const d = await db.notificationDelivery.findFirst({
    where: { id },
    select: {
      channel: true,
      status: true,
      notification: {
        select: {
          type: true,
          params: true,
          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              locale: true,
              status: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  });
  if (!d || d.status === "SENT") return;
  const { user, type } = d.notification;
  try {
    if (user.status !== "ACTIVE" || user.deletedAt) throw new Error("recipient is not active");
    const t = translatorFor(user.locale);
    const params = (d.notification.params ?? {}) as NotificationParams;
    const text = notificationText(t, user.locale, type, params);
    if (d.channel === "SMS") {
      if (!user.phone) throw new Error("recipient has no phone number");
      await getSmsProvider().send(user.phone, t("notifications.sms", { text }));
    } else {
      if (!user.email) throw new Error("recipient has no email address");
      const app = await appOf(user.id);
      const base = process.env.AUTH_URL?.replace(/\/+$/, "");
      const link = base ? `${base}${linkOf(type, app, params)}` : "";
      await getEmailProvider().send({
        to: user.email,
        subject: t("notifications.email.subject", { text }),
        text: [text, link, t("notifications.email.footer")].filter(Boolean).join("\n\n"),
      });
    }
  } catch (err) {
    await db.notificationDelivery.updateMany({
      where: { id },
      data: {
        attempts: { increment: 1 },
        lastError: (err instanceof Error ? err.message : String(err)).slice(0, 300),
        ...(last && { status: "FAILED" }),
      },
    });
    throw err;
  }
  await db.notificationDelivery.updateMany({
    where: { id },
    data: { attempts: { increment: 1 }, status: "SENT", sentAt: new Date(), lastError: null },
  });
}

/** Rows still QUEUED after 10 minutes (Redis was down when they were made) go back in the queue. */
export async function sweepDeliveries(): Promise<number> {
  const rows = await unscopedDb.notificationDelivery.findMany({
    where: {
      status: "QUEUED",
      createdAt: { lt: new Date(Date.now() - 10 * 60_000) },
      tenant: { status: "ACTIVE", deletedAt: null },
    },
    select: { id: true, tenantId: true },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  // Same jobId: a delivery that is already waiting or being retried is not added twice.
  await notificationsQueue().addBulk(
    rows.map((r) => ({
      name: "deliver",
      data: { deliveryId: r.id, tenantId: r.tenantId },
      opts: { jobId: r.id },
    })),
  );
  return rows.length;
}
