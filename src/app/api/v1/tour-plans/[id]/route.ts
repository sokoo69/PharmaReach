import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getPlanForReview } from "@/modules/tour-plans/approval";

/** Owner, assigned approver or national viewer only (checked in the service). */
export const GET = requirePermission<{ id: string }>(
  PERMS.tourplan.read,
  async (_req, { params, user }) => ok(await getPlanForReview(user, params.id)),
);
