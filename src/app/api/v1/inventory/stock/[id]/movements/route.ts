import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listMovements } from "@/modules/inventory/service";

/** History of one stock line, newest first. */
export const GET = requirePermission<{ id: string }>(
  PERMS.inventory.read,
  async (_req, { params, user }) => ok(await listMovements(user, params.id)),
);
