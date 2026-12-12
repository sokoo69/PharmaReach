import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { notificationListQuerySchema } from "@/modules/notifications/schema";
import { listNotifications } from "@/modules/notifications/service";

/** The signed-in user's own notifications, newest first. */
export const GET = requirePermission(PERMS.notification.read, async (req, { user }) => {
  const q = notificationListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listNotifications(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});
