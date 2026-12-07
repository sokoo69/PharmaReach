import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { cancelLeave } from "@/modules/leave/service";

type Params = { id: string };

/** The requester withdraws a pending leave, or an approved one before it starts. */
export const POST = requirePermission<Params>(
  PERMS.leave.create,
  async (_req, { params, user, meta }) => ok(await cancelLeave(user, params.id, meta)),
);
