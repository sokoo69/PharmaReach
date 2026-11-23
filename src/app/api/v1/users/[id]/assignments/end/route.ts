import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { endAssignmentSchema } from "@/modules/assignments/schema";
import { endAssignment } from "@/modules/assignments/service";

export const POST = requirePermission<{ id: string }>(
  PERMS.org.manage,
  async (req, { params, user, meta }) => {
    const input = endAssignmentSchema.parse(await readJson(req));
    return ok(await endAssignment(user, params.id, input, meta));
  },
);
