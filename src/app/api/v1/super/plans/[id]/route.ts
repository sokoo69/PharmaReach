import { ok, readJson, requireSuperAdmin } from "@/lib/api";
import { planInputSchema } from "@/modules/platform/schema";
import { updatePlan } from "@/modules/platform/service";

export const PUT = requireSuperAdmin<{ id: string }>(async (req, { params, user, meta }) =>
  ok(await updatePlan(user, params.id, planInputSchema.parse(await readJson(req)), meta)),
);
