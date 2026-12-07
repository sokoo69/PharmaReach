import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { rejectReturnSchema } from "@/modules/returns/schema";
import { rejectReturn } from "@/modules/returns/service";

type Params = { id: string };

export const POST = requirePermission<Params>(
  PERMS.return.approve,
  async (req, { params, user, meta }) => {
    const input = rejectReturnSchema.parse(await readJson(req));
    return ok(await rejectReturn(user, params.id, input, meta));
  },
);
