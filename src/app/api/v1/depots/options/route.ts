import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getDepotOptions } from "@/modules/depots/service";

/** People who can be assigned to a depot. */
export const GET = requirePermission(PERMS.depot.manage, async () => ok(await getDepotOptions()));
