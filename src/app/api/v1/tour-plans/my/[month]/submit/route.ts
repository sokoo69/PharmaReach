import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { monthSchema } from "@/modules/tour-plans/schema";
import { submitMyPlan } from "@/modules/tour-plans/service";

export const POST = requirePermission<{ month: string }>(
  PERMS.tourplan.create,
  async (_req, { params, user, meta }) =>
    ok(await submitMyPlan(user, monthSchema.parse(params.month), meta)),
);
