import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { unreadCount } from "@/modules/notifications/service";

/** Bell badge; polled, so it is one indexed count. */
export const GET = requirePermission(PERMS.notification.read, async (_req, { user }) =>
  ok({ unread: await unreadCount(user) }),
);
