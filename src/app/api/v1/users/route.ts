import { ok, requirePermission } from "@/lib/api";
import { parseListQuery } from "@/lib/pagination";
import { PERMS } from "@/lib/permissions";
import { listUsers } from "@/modules/users/service";

export const GET = requirePermission(PERMS.user.read, async (req) => {
  const query = parseListQuery(req.nextUrl.searchParams);
  const { items, total } = await listUsers(query);
  return ok(items, { page: query.page, pageSize: query.pageSize, total });
});
