import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { createUser } from "@/modules/users/account-service";
import { userCreateSchema, userListQuerySchema } from "@/modules/users/schema";
import { listUsers } from "@/modules/users/service";

export const GET = requirePermission(PERMS.user.read, async (req) => {
  const query = userListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total } = await listUsers(query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});

export const POST = requirePermission(PERMS.user.create, async (req, { user, meta }) => {
  const input = userCreateSchema.parse(await readJson(req));
  return ok(await createUser(user, input, meta), undefined, { status: 201 });
});
