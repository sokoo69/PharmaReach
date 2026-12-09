import { ok, requirePermission } from "@/lib/api";
import { listMyExports } from "@/modules/exports/service";

/** The caller's recent background exports. */
export const GET = requirePermission([], async (_req, { user }) => ok(await listMyExports(user)));
