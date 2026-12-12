import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { preferencesSchema } from "@/modules/notifications/schema";
import { getPreferences, savePreferences } from "@/modules/notifications/service";

export const GET = requirePermission(PERMS.notification.read, async (_req, { user }) =>
  ok(await getPreferences(user)),
);

export const PUT = requirePermission(PERMS.notification.read, async (req, { user, meta }) =>
  ok(await savePreferences(user, preferencesSchema.parse(await readJson(req)), meta)),
);
