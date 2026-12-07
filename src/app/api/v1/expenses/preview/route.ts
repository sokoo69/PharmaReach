import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { expenseDayQuerySchema } from "@/modules/expenses/schema";
import { previewExpense } from "@/modules/expenses/service";

/** The caller's own day: route, DA/TA as it stands now, and the claim already sent. */
export const GET = requirePermission(PERMS.expense.create, async (req, { user }) => {
  const { day } = expenseDayQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await previewExpense(user, day));
});
