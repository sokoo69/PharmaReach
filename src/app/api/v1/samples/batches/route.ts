import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { batchInputSchema } from "@/modules/samples/schema";
import { createBatch, listBatches } from "@/modules/samples/service";

/** Sample batches with received / out with MPOs / available. */
export const GET = requirePermission(PERMS.sample.read, async () => ok(await listBatches()));

export const POST = requirePermission(PERMS.sample.allocate, async (req, { user, meta }) => {
  const input = batchInputSchema.parse(await readJson(req));
  return ok(await createBatch(user, input, meta), undefined, { status: 201 });
});
