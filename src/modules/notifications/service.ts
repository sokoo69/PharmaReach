/** The signed-in user's own notifications and preferences. */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { skipTake } from "@/lib/pagination";
import { CATEGORIES, channelsFor, type NotificationParams } from "./catalog";
import type {
  MarkReadInput,
  NotificationDto,
  NotificationListQuery,
  PreferencesDto,
  PreferencesInput,
} from "./schema";

/** Only the owner's rows, and only those meant for the app. */
const mine = (user: SessionUser) => ({ userId: user.id, inApp: true });

export async function listNotifications(
  user: SessionUser,
  q: NotificationListQuery,
): Promise<{ items: NotificationDto[]; total: number }> {
  const where = { ...mine(user), ...(q.unread && { readAt: null }) };
  const [rows, total] = await Promise.all([
    db.notification.findMany({
      where,
      select: { id: true, type: true, params: true, readAt: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      ...skipTake(q),
    }),
    db.notification.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      type: r.type,
      params: (r.params ?? {}) as NotificationParams,
      readAt: r.readAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
  };
}

export const unreadCount = (user: SessionUser): Promise<number> =>
  db.notification.count({ where: { ...mine(user), readAt: null } });

export async function markRead(
  user: SessionUser,
  input: MarkReadInput,
  meta: RequestMeta,
): Promise<{ unread: number }> {
  const { count } = await db.notification.updateMany({
    where: { ...mine(user), readAt: null, ...("ids" in input && { id: { in: input.ids } }) },
    data: { readAt: new Date() },
  });
  if (count) {
    await audit(user, meta, {
      entity: "Notification",
      entityId: "ids" in input && input.ids.length === 1 ? input.ids[0] : user.id,
      action: "notification.read",
      after: { count },
    });
  }
  return { unread: await unreadCount(user) };
}

export async function getPreferences(user: SessionUser): Promise<PreferencesDto> {
  const row = await db.user.findFirstOrThrow({
    where: { id: user.id },
    select: {
      email: true,
      phone: true,
      notificationPreferences: {
        select: { category: true, inApp: true, email: true, sms: true },
      },
    },
  });
  return {
    email: row.email,
    phone: row.phone,
    preferences: CATEGORIES.map((category) => ({
      category,
      ...channelsFor(category, row.notificationPreferences),
    })),
  };
}

export async function savePreferences(
  user: SessionUser,
  input: PreferencesInput,
  meta: RequestMeta,
): Promise<PreferencesDto> {
  const before = await getPreferences(user);
  await db.$transaction(async (tx) => {
    for (const { category, ...channels } of input.preferences) {
      await tx.notificationPreference.upsert({
        where: {
          tenantId_userId_category: { tenantId: user.tenantId, userId: user.id, category },
        },
        create: { userId: user.id, category, ...channels },
        update: channels,
      });
    }
  });
  const after = await getPreferences(user);
  const flat = (p: PreferencesDto) =>
    Object.fromEntries(p.preferences.map(({ category, ...c }) => [category, c]));
  await audit(user, meta, {
    entity: "NotificationPreference",
    entityId: user.id,
    action: "notification.preferences",
    before: flat(before),
    after: flat(after),
  });
  return after;
}
