import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { returnInputSchema, returnListQuerySchema } from "@/modules/returns/schema";
import { createReturn, listReturns } from "@/modules/returns/service";

/** Return claims in scope (territory, or the user's depot), newest first. */
export const GET = requirePermission(PERMS.return.read, async (req, { user }) => {
  const q = returnListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listReturns(user, q);
  return ok(items, { page: q.page, pageSize: q.pageSize, total });
});

export const POST = requirePermission(PERMS.return.create, async (req, { user, meta }) => {
  const input = returnInputSchema.parse(await readJson(req));
  return ok(await createReturn(user, input, meta), undefined, { status: 201 });
});
