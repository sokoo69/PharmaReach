import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { invoiceListQuerySchema } from "@/modules/billing/schema";
import { listInvoices } from "@/modules/billing/service";

export const GET = requirePermission(PERMS.billing.manage, async (req) => {
  const query = invoiceListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listInvoices(query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});
