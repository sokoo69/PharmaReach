import { ok, requireSuperAdmin } from "@/lib/api";
import { revenueSummary } from "@/modules/platform/service";

/** Payments by month, recurring revenue, companies per plan, refunds to make. */
export const GET = requireSuperAdmin(async () => ok(await revenueSummary()));
