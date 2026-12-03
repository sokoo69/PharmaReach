import { ok, requirePermission } from "@/lib/api";
import { db } from "@/lib/db";
import { PERMS } from "@/lib/permissions";
import { listFieldPeople } from "@/modules/plan-deviation/service";

/** Pickers for the allocation screen: active products and field people in the allocator's scope. */
export const GET = requirePermission(PERMS.sample.allocate, async (_req, { user }) => {
  const [products, people] = await Promise.all([
    db.product.findMany({
      where: { deletedAt: null },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    listFieldPeople(user),
  ]);
  return ok({ products, people });
});
