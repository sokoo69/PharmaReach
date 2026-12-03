import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { receiveInputSchema } from "@/modules/inventory/schema";
import { receiveStock } from "@/modules/inventory/service";

/** Goods received at a depot (adds to the batch line). */
export const POST = requirePermission(PERMS.inventory.manage, async (req, { user, meta }) => {
  const input = receiveInputSchema.parse(await readJson(req));
  return ok(await receiveStock(user, input, meta), undefined, { status: 201 });
});
