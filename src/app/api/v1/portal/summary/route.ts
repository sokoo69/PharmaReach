import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getPortalSummary } from "@/modules/portal/service";

export const GET = requirePermission(PERMS.distributor.portal, async (_req, { user }) =>
  ok(await getPortalSummary(user)),
);
