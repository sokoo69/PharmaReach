import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { reimburseSchema } from "@/modules/expenses/schema";
import { reimburseExpenses } from "@/modules/expenses/service";

/** Accounts: mark all of an MPO's approved claims in a month as paid (day + reference). */
export const POST = requirePermission(PERMS.expense.reimburse, async (req, { user, meta }) => {
  const input = reimburseSchema.parse(await readJson(req));
  return ok(await reimburseExpenses(user, input, meta));
});
