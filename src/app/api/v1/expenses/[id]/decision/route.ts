import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { expenseDecisionSchema } from "@/modules/expenses/schema";
import { decideExpense } from "@/modules/expenses/service";

type Params = { id: string };

/** Approve or reject a submitted claim of someone in scope (never one's own). */
export const POST = requirePermission<Params>(
  PERMS.expense.approve,
  async (req, { params, user, meta }) => {
    const input = expenseDecisionSchema.parse(await readJson(req));
    return ok(await decideExpense(user, params.id, input, meta));
  },
);
