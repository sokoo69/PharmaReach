import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { markReadSchema } from "@/modules/notifications/schema";
import { markRead } from "@/modules/notifications/service";

export const POST = requirePermission(PERMS.notification.read, async (req, { user, meta }) =>
  ok(await markRead(user, markReadSchema.parse(await readJson(req)), meta)),
);
