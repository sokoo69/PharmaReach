import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { approveReturnSchema } from "@/modules/returns/schema";
import { approveReturn } from "@/modules/returns/service";

type Params = { id: string };

export const POST = requirePermission<Params>(
  PERMS.return.approve,
  async (req, { params, user, meta }) => {
    const input = approveReturnSchema.parse(await readJson(req));
    return ok(await approveReturn(user, params.id, input, meta));
  },
);
