import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { assignSchema } from "@/modules/assignments/schema";
import { assign, getAssignmentHistory } from "@/modules/assignments/service";

type Params = { id: string };

export const GET = requirePermission<Params>(
  [PERMS.user.read, PERMS.org.read],
  async (_req, { params }) => ok(await getAssignmentHistory(params.id)),
);

/** Assign, or transfer when an open assignment exists. */
export const POST = requirePermission<Params>(
  PERMS.org.manage,
  async (req, { params, user, meta }) => {
    const input = assignSchema.parse(await readJson(req));
    return ok(await assign(user, params.id, input, meta), undefined, { status: 201 });
  },
);
