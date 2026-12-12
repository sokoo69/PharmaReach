import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { riskListQuerySchema } from "@/modules/visit-risk/schema";
import { listVisitRisks } from "@/modules/visit-risk/service";

/** Visits with fake-visit signals, in the viewer's scope. */
export const GET = requirePermission(PERMS.dcr.review, async (req, { user }) => {
  const q = riskListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listVisitRisks(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});
