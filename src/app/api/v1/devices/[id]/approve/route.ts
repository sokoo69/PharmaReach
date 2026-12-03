import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { approveDevice } from "@/modules/devices/service";

/** Make this the user's one active device (retires the previous one). */
export const POST = requirePermission<{ id: string }>(
  PERMS.user.update,
  async (_req, { params, user, meta }) => ok(await approveDevice(user, params.id, meta)),
);
