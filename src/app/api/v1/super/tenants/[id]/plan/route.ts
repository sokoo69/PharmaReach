import { ok, readJson, requireSuperAdmin } from "@/lib/api";
import { tenantPlanSchema } from "@/modules/platform/schema";
import { setTenantPlan } from "@/modules/platform/service";

/** Give a company a plan by hand, with an optional last day. */
export const PUT = requireSuperAdmin<{ id: string }>(async (req, { params, user, meta }) =>
  ok(await setTenantPlan(user, params.id, tenantPlanSchema.parse(await readJson(req)), meta)),
);
