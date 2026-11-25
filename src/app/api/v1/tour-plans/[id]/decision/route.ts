import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { decidePlan } from "@/modules/tour-plans/approval";
import { decisionSchema } from "@/modules/tour-plans/schema";

/** Approve or reject (comment required) a plan assigned to me. */
export const POST = requirePermission<{ id: string }>(
  PERMS.tourplan.approve,
  async (req, { params, user, meta }) => {
    const input = decisionSchema.parse(await readJson(req));
    return ok(await decidePlan(user, params.id, input, meta));
  },
);
