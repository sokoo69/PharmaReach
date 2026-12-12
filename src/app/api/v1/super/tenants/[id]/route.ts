import { ok, requireSuperAdmin } from "@/lib/api";
import { tenantUsage } from "@/modules/platform/service";

/** One company: plan, usage against limits, recent activity, invoices, support views. */
export const GET = requireSuperAdmin<{ id: string }>(async (_req, { params }) =>
  ok(await tenantUsage(params.id)),
);
