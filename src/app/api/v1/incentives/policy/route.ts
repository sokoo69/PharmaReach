import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { proposalSchema } from "@/modules/incentives/schema";
import { getPolicy, proposeRule } from "@/modules/incentives/policy";

/** The rule in force, the pending proposal and recent decisions. */
export const GET = requirePermission(PERMS.incentive.read, async () => ok(await getPolicy()));

/** Propose a new rule; it applies once the National Sales Manager approves it. */
export const POST = requirePermission(PERMS.incentive.manage, async (req, { user, meta }) => {
  const input = proposalSchema.parse(await readJson(req));
  return ok(await proposeRule(user, input, meta), undefined, { status: 201 });
});
