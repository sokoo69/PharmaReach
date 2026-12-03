import { z } from "zod";
import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { depotInputSchema } from "@/modules/depots/schema";
import { createDepot, listDepots } from "@/modules/depots/service";

const query = z.object({ q: z.string().trim().max(100).optional() });

/** Depots in scope (Depot Manager: own depot only). */
export const GET = requirePermission(PERMS.depot.read, async (req, { user }) =>
  ok(await listDepots(user, query.parse(Object.fromEntries(req.nextUrl.searchParams)).q)),
);

export const POST = requirePermission(PERMS.depot.manage, async (req, { user, meta }) => {
  const input = depotInputSchema.parse(await readJson(req));
  return ok(await createDepot(user, input, meta), undefined, { status: 201 });
});
