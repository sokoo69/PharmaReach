import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getMyCount, submitCount } from "@/modules/samples/reconcile";
import { countInputSchema } from "@/modules/samples/schema";

/** The signed-in MPO's held batches and this month's count. */
export const GET = requirePermission(PERMS.sample.issue, async (_req, { user }) =>
  ok(await getMyCount(user)),
);

/** Submit (or resubmit) this month's physical count; it goes to the MPO's Area Manager. */
export const POST = requirePermission(PERMS.sample.issue, async (req, { user, meta }) => {
  const input = countInputSchema.parse(await readJson(req));
  return ok(await submitCount(user, input, meta));
});
