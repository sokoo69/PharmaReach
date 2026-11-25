import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { checkOutSchema } from "@/modules/dcr/schema";
import { checkOut } from "@/modules/dcr/service";

/** GPS check-out of one's own open visit. Repeating it returns the stored check-out. */
export const POST = requirePermission<{ id: string }>(
  PERMS.dcr.create,
  async (req, { params, user, meta }) => {
    const fix = checkOutSchema.parse(await readJson(req));
    return ok(await checkOut(user, params.id, fix, meta));
  },
);
