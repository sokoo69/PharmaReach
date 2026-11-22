import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { auditQuerySchema } from "@/modules/audit/schema";
import { listAuditLogs } from "@/modules/audit/service";

export const GET = requirePermission(PERMS.audit.read, async (req) => {
  const query = auditQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listAuditLogs(query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});
