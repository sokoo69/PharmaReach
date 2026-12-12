import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { markPaid } from "@/modules/incentives/periods";
import { payoutSchema } from "@/modules/incentives/schema";

/** Accounts: record that a frozen month's incentives were paid. */
export const POST = requirePermission(PERMS.incentive.payout, async (req, { user, meta }) =>
  ok(await markPaid(user, payoutSchema.parse(await readJson(req)), meta)),
);
