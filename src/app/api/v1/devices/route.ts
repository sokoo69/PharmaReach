import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { deviceListQuery } from "@/modules/devices/schema";
import { listDevices } from "@/modules/devices/service";

/** Field users' devices (waiting for approval first). */
export const GET = requirePermission(PERMS.user.update, async (req) =>
  ok(await listDevices(deviceListQuery.parse(Object.fromEntries(req.nextUrl.searchParams)))),
);
