import { ok, readJson, requireSuperAdmin } from "@/lib/api";
import { tenantStatusSchema } from "@/modules/tenants/schema";
import { setTenantStatus } from "@/modules/tenants/service";

export const PATCH = requireSuperAdmin<{ id: string }>(async (req, { params, user, meta }) => {
  const { status } = tenantStatusSchema.parse(await readJson(req));
  return ok(await setTenantStatus(user, params.id, status, meta));
});
