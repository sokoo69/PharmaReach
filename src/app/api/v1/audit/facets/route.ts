import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getAuditFacets } from "@/modules/audit/service";

export const GET = requirePermission(PERMS.audit.read, async () => ok(await getAuditFacets()));
