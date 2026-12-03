import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { distributorInputSchema, distributorListQuerySchema } from "@/modules/distributors/schema";
import { createDistributor, listDistributors } from "@/modules/distributors/service";

/** Distributors of the depots in scope. */
export const GET = requirePermission(PERMS.distributor.read, async (req, { user }) => {
  const query = distributorListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listDistributors(user, query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});

export const POST = requirePermission(PERMS.distributor.manage, async (req, { user, meta }) => {
  const input = distributorInputSchema.parse(await readJson(req));
  return ok(await createDistributor(user, input, meta), undefined, { status: 201 });
});
