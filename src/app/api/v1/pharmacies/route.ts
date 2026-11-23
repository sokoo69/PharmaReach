import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { pharmacyInputSchema, pharmacyListQuerySchema } from "@/modules/pharmacies/schema";
import { createPharmacy, listPharmacies } from "@/modules/pharmacies/service";

/** Scoped to the user's territories (MPO: own territory only). */
export const GET = requirePermission(PERMS.pharmacy.read, async (req, { user }) => {
  const query = pharmacyListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listPharmacies(user, query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});

export const POST = requirePermission(PERMS.pharmacy.create, async (req, { user, meta }) => {
  const input = pharmacyInputSchema.parse(await readJson(req));
  return ok(await createPharmacy(user, input, meta), undefined, { status: 201 });
});
