import { ok, readJson, requireSuperAdmin } from "@/lib/api";
import { planCreateSchema } from "@/modules/platform/schema";
import { createPlan, listPlans } from "@/modules/platform/service";

export const GET = requireSuperAdmin(async () => ok(await listPlans()));

export const POST = requireSuperAdmin(async (req, { user, meta }) =>
  ok(await createPlan(user, planCreateSchema.parse(await readJson(req)), meta), undefined, {
    status: 201,
  }),
);
