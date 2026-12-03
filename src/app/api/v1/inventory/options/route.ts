import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getInventoryOptions } from "@/modules/inventory/service";

/** Depots in scope and products, for filters and the receive form. */
export const GET = requirePermission(PERMS.inventory.read, async (_req, { user }) =>
  ok(await getInventoryOptions(user)),
);
