import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getNextBest } from "@/server/ai/service";

/** The signed-in MPO's next best actions and highest potential doctors (own territory today). */
export const GET = requirePermission(PERMS.doctor.read, async (_req, { user }) =>
  ok(await getNextBest(user.id)),
);
