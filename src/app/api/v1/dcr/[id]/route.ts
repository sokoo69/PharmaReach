import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getDcr } from "@/modules/dcr/query";

/** One visit report: own, or in the viewer's territories. */
export const GET = requirePermission<{ id: string }>(
  PERMS.dcr.read,
  async (_req, { params, user }) => ok(await getDcr(user, params.id)),
);
