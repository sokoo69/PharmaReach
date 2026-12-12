import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { billingOverview } from "@/modules/billing/service";

/** The company's plan, usage against its limits, and the plans on offer. */
export const GET = requirePermission(PERMS.billing.manage, async () => ok(await billingOverview()));
