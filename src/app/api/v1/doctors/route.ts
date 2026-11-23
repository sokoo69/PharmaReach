import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { doctorInputSchema, doctorListQuerySchema } from "@/modules/doctors/schema";
import { createDoctor, listDoctors } from "@/modules/doctors/service";

/** Scoped to the user's territories (MPO: own territory only). */
export const GET = requirePermission(PERMS.doctor.read, async (req, { user }) => {
  const query = doctorListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listDoctors(user, query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});

export const POST = requirePermission(PERMS.doctor.create, async (req, { user, meta }) => {
  const input = doctorInputSchema.parse(await readJson(req));
  return ok(await createDoctor(user, input, meta), undefined, { status: 201 });
});
