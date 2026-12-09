import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { withdrawProposal } from "@/modules/incentives/policy";

/** The proposer takes back their pending proposal. */
export const POST = requirePermission<{ id: string }>(
  PERMS.incentive.manage,
  async (_req, { params, user, meta }) => ok(await withdrawProposal(user, params.id, meta)),
);
