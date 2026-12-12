import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { distributorUserInputSchema } from "@/modules/distributors/schema";
import { linkUser, listPortalUsers } from "@/modules/distributors/portal-users";

/** People who sign in to the portal for this distributor, and who could be added. */
export const GET = requirePermission<{ id: string }>(
  PERMS.distributor.manage,
  async (_req, { params, user }) => ok(await listPortalUsers(user, params.id)),
);

export const POST = requirePermission<{ id: string }>(
  PERMS.distributor.manage,
  async (req, { params, user, meta }) => {
    const { userId } = distributorUserInputSchema.parse(await readJson(req));
    return ok(await linkUser(user, params.id, userId, meta), undefined, { status: 201 });
  },
);
