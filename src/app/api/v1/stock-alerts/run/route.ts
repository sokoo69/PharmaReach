import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { runStockAlertsNow } from "@/modules/stock-alerts/service";

/** Runs the daily stock check now for this company. */
export const POST = requirePermission(PERMS.inventory.manage, async (_req, { user, meta }) =>
  ok(await runStockAlertsNow(user, meta)),
);
