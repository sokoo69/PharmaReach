import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { disputeDecisionSchema } from "@/modules/incentives/schema";
import { resolveDispute } from "@/modules/incentives/periods";

/** Resolve or reject an open dispute with a note. */
export const POST = requirePermission<{ id: string }>(
  PERMS.incentive.manage,
  async (req, { params, user, meta }) => {
    const input = disputeDecisionSchema.parse(await readJson(req));
    return ok(await resolveDispute(user, params.id, input, meta));
  },
);
