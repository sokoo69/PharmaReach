import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { decideCount } from "@/modules/samples/reconcile";
import { countDecisionSchema } from "@/modules/samples/schema";

/** Approve (writes ADJUST ledger rows) or reject a count; only its assigned approver. */
export const POST = requirePermission<{ id: string }>(
  PERMS.sample.reconcile,
  async (req, { params, user, meta }) => {
    const input = countDecisionSchema.parse(await readJson(req));
    return ok(await decideCount(user, params.id, input, meta));
  },
);
