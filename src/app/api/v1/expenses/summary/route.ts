import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { summaryQuerySchema } from "@/modules/expenses/schema";
import { expenseSummary } from "@/modules/expenses/service";

/** Monthly totals per MPO. Export: /api/v1/exports/expense-summary. */
export const GET = requirePermission(PERMS.expense.read, async (req, { user }) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const { month } = summaryQuerySchema.parse(params);
  const others = can(user, PERMS.expense.approve) || can(user, PERMS.expense.reimburse);
  const data = await expenseSummary(user, month, others);
  return ok(data);
});
