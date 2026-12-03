import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { lockDevice } from "@/modules/devices/service";

/** Remote lock: ends the device's sessions and wipes its offline data. */
export const POST = requirePermission<{ id: string }>(
  PERMS.user.update,
  async (_req, { params, user, meta }) => ok(await lockDevice(user, params.id, meta)),
);
