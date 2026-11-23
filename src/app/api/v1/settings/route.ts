import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { companySettingsSchema } from "@/modules/settings/schema";
import { getCompanySettings, updateCompanySettings } from "@/modules/settings/service";

export const GET = requirePermission(PERMS.settings.manage, async () =>
  ok(await getCompanySettings()),
);

export const PUT = requirePermission(PERMS.settings.manage, async (req, { user, meta }) => {
  const input = companySettingsSchema.parse(await readJson(req));
  return ok(await updateCompanySettings(user, input, meta));
});
