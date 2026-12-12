import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { riskReviewSchema } from "@/modules/visit-risk/schema";
import { reviewVisit } from "@/modules/visit-risk/service";

/** Decide that a flagged visit was real or fake. */
export const POST = requirePermission<{ id: string }>(
  PERMS.dcr.review,
  async (req, { params, user, meta }) =>
    ok(await reviewVisit(user, params.id, riskReviewSchema.parse(await readJson(req)), meta)),
);
