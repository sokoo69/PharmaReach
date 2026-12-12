/**
 * Sends a notification. Called after the change is committed; it never throws, because a
 * notification problem must not undo or fail the work it reports.
 */
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { notificationsQueue } from "@/lib/queue";
import { getTenantId } from "@/lib/tenant-context";
import { categoryOf, channelsFor, type NotificationParams, type NotificationType } from "./catalog";

type Recipient = string | null | undefined;
export type NotifyInput = {
  type: NotificationType;
  /** User ids. A function is resolved inside the try, so lookups cannot fail the caller either. */
  to: readonly Recipient[] | (() => Promise<readonly Recipient[]>);
  params?: NotificationParams;
  /** The person who did it: never told about their own action. */
  actorId?: string | null;
  /** At most one notification per user with this key, ever. */
  dedupeKey?: string;
};

export async function notify(input: NotifyInput): Promise<void> {
  try {
    await send(input);
  } catch (err) {
    console.error(`[notifications] ${input.type} failed`, err);
  }
}

async function send(input: NotifyInput): Promise<void> {
  const to = typeof input.to === "function" ? await input.to() : input.to;
  const ids = [...new Set(to)].filter((id): id is string => !!id && id !== input.actorId);
  if (!ids.length) return;
  const category = categoryOf(input.type);
  const users = await db.user.findMany({
    where: { id: { in: ids }, status: "ACTIVE", deletedAt: null },
    select: {
      id: true,
      email: true,
      phone: true,
      notificationPreferences: {
        where: { category },
        select: { category: true, inApp: true, email: true, sms: true },
      },
    },
  });
  const planned = users
    .map((u) => {
      const c = channelsFor(category, u.notificationPreferences);
      const channels = [
        ...(c.email && u.email ? (["EMAIL"] as const) : []),
        ...(c.sms && u.phone ? (["SMS"] as const) : []),
      ];
      return { id: randomUUID(), userId: u.id, inApp: c.inApp, channels };
    })
    // Everything switched off: nothing to store.
    .filter((p) => p.inApp || p.channels.length);
  if (!planned.length) return;

  await db.notification.createMany({
    data: planned.map((p) => ({
      id: p.id,
      userId: p.userId,
      type: input.type,
      params: input.params ?? {},
      inApp: p.inApp,
      dedupeKey: input.dedupeKey ?? null,
    })),
    skipDuplicates: true,
  });
  const outbound = planned.filter((p) => p.channels.length);
  if (!outbound.length) return;
  // With a dedupeKey some rows may have been skipped: only new ones are sent.
  const created = new Set(
    (
      await db.notification.findMany({
        where: { id: { in: outbound.map((p) => p.id) } },
        select: { id: true },
      })
    ).map((n) => n.id),
  );
  const deliveries = outbound
    .filter((p) => created.has(p.id))
    .flatMap((p) =>
      p.channels.map((channel) => ({ id: randomUUID(), notificationId: p.id, channel })),
    );
  if (!deliveries.length) return;
  await db.notificationDelivery.createMany({ data: deliveries });
  await enqueueDeliveries(deliveries.map((d) => ({ deliveryId: d.id, tenantId: getTenantId() })));
}

/**
 * Redis down or slow: give up after 2 s. The rows stay QUEUED and the worker's sweep
 * (delivery.ts) picks them up later.
 */
async function enqueueDeliveries(jobs: { deliveryId: string; tenantId: string }[]): Promise<void> {
  const add = notificationsQueue().addBulk(
    jobs.map((data) => ({ name: "deliver", data, opts: { jobId: data.deliveryId } })),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("notification queue is not reachable")), 2000);
  });
  add.catch(() => {}); // Losing the race must not become an unhandled rejection.
  await Promise.race([add, timeout]).finally(() => clearTimeout(timer));
}
