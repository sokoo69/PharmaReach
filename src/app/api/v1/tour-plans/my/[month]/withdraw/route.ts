import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { monthSchema } from "@/modules/tour-plans/schema";
import { withdrawMyPlan } from "@/modules/tour-plans/service";

/** Pull a submitted plan back to draft. */
export const POST = requirePermission<{ month: string }>(
  PERMS.tourplan.create,
  async (_req, { params, user, meta }) =>
    ok(await withdrawMyPlan(user, monthSchema.parse(params.month), meta)),
);
