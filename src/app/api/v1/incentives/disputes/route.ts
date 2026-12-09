import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { disputeListSchema, disputeSchema } from "@/modules/incentives/schema";
import { createDispute, listDisputes } from "@/modules/incentives/periods";

/** Disputes of people in scope for a month. */
export const GET = requirePermission(PERMS.incentive.manage, async (req, { user }) => {
  const q = disputeListSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await listDisputes(user, q.month, q.status));
});

/** MPO: flag their own calculated incentive for a month (open months only). */
export const POST = requirePermission(PERMS.incentive.dispute, async (req, { user, meta }) => {
  const { month, reason } = disputeSchema.parse(await readJson(req));
  return ok(await createDispute(user, month, reason, meta), undefined, { status: 201 });
});
