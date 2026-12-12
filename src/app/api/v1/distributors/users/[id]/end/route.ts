import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { unlinkUser } from "@/modules/distributors/portal-users";

export const POST = requirePermission<{ id: string }>(
  PERMS.distributor.manage,
  async (_req, { params, user, meta }) => ok(await unlinkUser(user, params.id, meta)),
);
