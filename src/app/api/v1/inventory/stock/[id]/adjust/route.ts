import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { adjustInputSchema } from "@/modules/inventory/schema";
import { adjustStock } from "@/modules/inventory/service";

/** Signed stock correction with a reason (never below zero). */
export const POST = requirePermission<{ id: string }>(
  PERMS.inventory.manage,
  async (req, { params, user, meta }) => {
    const input = adjustInputSchema.parse(await readJson(req));
    return ok(await adjustStock(user, params.id, input, meta));
  },
);
