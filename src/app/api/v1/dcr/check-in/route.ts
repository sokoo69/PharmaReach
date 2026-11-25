import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { checkInSchema } from "@/modules/dcr/schema";
import { checkIn } from "@/modules/dcr/service";

/** GPS check-in. Validity, distance and time are decided on the server. Idempotent on clientUuid. */
export const POST = requirePermission(PERMS.dcr.create, async (req, { user, meta }) => {
  const input = checkInSchema.parse(await readJson(req));
  return ok(await checkIn(user, input, meta), undefined, { status: 201 });
});
