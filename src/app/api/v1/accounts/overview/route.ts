import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { accountsQuerySchema } from "@/modules/accounts/schema";
import { accountsOverview } from "@/modules/accounts/service";

/** Accounts / HR dashboard: pending expenses, incentive payouts, attendance. Company-wide. */
export const GET = requirePermission(
  [PERMS.expense.read, PERMS.incentive.read, PERMS.attendance.read, PERMS.org.national],
  async (req, { user }) => {
    const { month } = accountsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    return ok(await accountsOverview(user, month));
  },
);
