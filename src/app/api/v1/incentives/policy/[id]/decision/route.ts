import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { decisionSchema } from "@/modules/incentives/schema";
import { decideProposal } from "@/modules/incentives/policy";

/** National Sales Manager: approve or reject a pending proposal (not their own). */
export const POST = requirePermission<{ id: string }>(
  PERMS.incentive.approve,
  async (req, { params, user, meta }) => {
    const input = decisionSchema.parse(await readJson(req));
    return ok(await decideProposal(user, params.id, input, meta));
  },
);
