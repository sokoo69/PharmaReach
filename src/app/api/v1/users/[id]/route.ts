import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getUser, updateUser } from "@/modules/users/account-service";
import { userUpdateSchema } from "@/modules/users/schema";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.user.read, async (_req, { params }) =>
  ok(await getUser(params.id)),
);

export const PATCH = requirePermission<Params>(
  PERMS.user.update,
  async (req, { params, user, meta }) => {
    const input = userUpdateSchema.parse(await readJson(req));
    return ok(await updateUser(user, params.id, input, meta));
  },
);
