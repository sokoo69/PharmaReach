import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { outstandingQuerySchema } from "@/modules/dues/schema";
import { listOutstanding } from "@/modules/dues/service";

/** Outstanding per pharmacy, largest due first. meta.totalDue: sum over the filter. */
export const GET = requirePermission(PERMS.payment.read, async (req, { user }) => {
  const q = outstandingQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total, totalDue } = await listOutstanding(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total, totalDue });
});
