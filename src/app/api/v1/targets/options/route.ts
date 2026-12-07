import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getTargetOptions } from "@/modules/targets/service";

/** Territories in scope, products and distributors, for filters and the target form. */
export const GET = requirePermission(PERMS.target.read, async (_req, { user }) =>
  ok(await getTargetOptions(user)),
);
