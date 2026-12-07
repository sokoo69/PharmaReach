import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getReturn } from "@/modules/returns/service";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.return.read, async (_req, { params, user }) =>
  ok(await getReturn(user, params.id)),
);
