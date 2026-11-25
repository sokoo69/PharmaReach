import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listApprovals } from "@/modules/tour-plans/approval";

/** Plans assigned to me for approval: pending first, then recently decided. */
export const GET = requirePermission(PERMS.tourplan.approve, async (_req, { user }) =>
  ok(await listApprovals(user)),
);
