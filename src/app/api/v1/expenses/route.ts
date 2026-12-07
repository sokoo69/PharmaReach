import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { expenseListQuerySchema, expenseSubmitSchema } from "@/modules/expenses/schema";
import { listExpenses, submitExpense } from "@/modules/expenses/service";

/** Own claims; approvers also see claims of people in their scope. meta.totalDue = sum of totals. */
export const GET = requirePermission(PERMS.expense.read, async (req, { user }) => {
  const q = expenseListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const { items, total, totalAmount } = await listExpenses(
    user,
    q,
    can(user, PERMS.expense.approve),
  );
  return ok(items, { page: q.page, pageSize: q.pageSize, total, totalDue: totalAmount });
});

/** Submit (or resubmit) the caller's claim for a day; amounts are calculated by the server. */
export const POST = requirePermission(PERMS.expense.create, async (req, { user, meta }) => {
  const input = expenseSubmitSchema.parse(await readJson(req));
  return ok(await submitExpense(user, input, meta), undefined, { status: 201 });
});
