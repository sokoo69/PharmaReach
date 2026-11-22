import { ok, readJson, requireSuperAdmin } from "@/lib/api";
import { tenantCreateSchema, tenantListQuerySchema } from "@/modules/tenants/schema";
import { createTenant, listTenants } from "@/modules/tenants/service";

export const GET = requireSuperAdmin(async (req) => {
  const query = tenantListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listTenants(query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});

export const POST = requireSuperAdmin(async (req, { user, meta }) => {
  const input = tenantCreateSchema.parse(await readJson(req));
  return ok(await createTenant(user, input, meta), undefined, { status: 201 });
});
