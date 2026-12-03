import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listCountsToReview } from "@/modules/samples/reconcile";

/** Counts waiting for my approval, then the ones I decided recently. */
export const GET = requirePermission(PERMS.sample.reconcile, async (_req, { user }) =>
  ok(await listCountsToReview(user)),
);
