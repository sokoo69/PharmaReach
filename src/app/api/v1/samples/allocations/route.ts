import { z } from "zod";
import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { allocationInputSchema } from "@/modules/samples/schema";
import { allocate, listAllocations } from "@/modules/samples/service";
import { monthSchema } from "@/modules/tour-plans/schema";

const query = z.object({ month: monthSchema, mpoId: z.string().max(40).optional() });

/** A month's allocations, limited to MPOs in the viewer's scope. */
export const GET = requirePermission(PERMS.sample.read, async (req, { user }) =>
  ok(await listAllocations(user, query.parse(Object.fromEntries(req.nextUrl.searchParams)))),
);

/** Allocate a quantity of one batch to an MPO for a month (never more than the batch has left). */
export const POST = requirePermission(PERMS.sample.allocate, async (req, { user, meta }) => {
  const input = allocationInputSchema.parse(await readJson(req));
  return ok(await allocate(user, input, meta), undefined, { status: 201 });
});
