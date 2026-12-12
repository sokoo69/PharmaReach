import { ok, readJson, requireSuperAdmin } from "@/lib/api";
import { refundSchema } from "@/modules/platform/schema";
import { markRefunded } from "@/modules/platform/service";

/** Records that a double payment was sent back. */
export const POST = requireSuperAdmin<{ id: string }>(async (req, { params, user, meta }) => {
  const { note } = refundSchema.parse(await readJson(req));
  await markRefunded(user, params.id, note, meta);
  return ok(null);
});
