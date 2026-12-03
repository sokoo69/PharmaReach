import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { batchUpdateSchema } from "@/modules/samples/schema";
import { updateBatch } from "@/modules/samples/service";

export const PATCH = requirePermission<{ id: string }>(
  PERMS.sample.allocate,
  async (req, { params, user, meta }) => {
    const input = batchUpdateSchema.parse(await readJson(req));
    return ok(await updateBatch(user, params.id, input, meta));
  },
);
