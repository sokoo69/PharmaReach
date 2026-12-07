import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { leaveDecisionSchema } from "@/modules/leave/schema";
import { decideLeave } from "@/modules/leave/service";

type Params = { id: string };

/** Approve or reject a pending request of someone in scope (never one's own). */
export const POST = requirePermission<Params>(
  PERMS.leave.approve,
  async (req, { params, user, meta }) => {
    const input = leaveDecisionSchema.parse(await readJson(req));
    return ok(await decideLeave(user, params.id, input, meta));
  },
);
