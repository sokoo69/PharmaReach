import { z } from "zod";
import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getMpoStock } from "@/modules/samples/service";

/** An MPO's sample stock by batch (default: the signed-in user's own). */
export const GET = requirePermission(PERMS.sample.read, async (req, { user }) => {
  const userId = z
    .string()
    .max(40)
    .optional()
    .parse(req.nextUrl.searchParams.get("userId") ?? undefined);
  return ok(await getMpoStock(user, userId ?? user.id));
});
