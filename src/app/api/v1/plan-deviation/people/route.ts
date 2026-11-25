import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listFieldPeople } from "@/modules/plan-deviation/service";

/** Field people whose planned vs actual the viewer may open. */
export const GET = requirePermission(PERMS.tourplan.read, async (_req, { user }) =>
  ok(await listFieldPeople(user)),
);
