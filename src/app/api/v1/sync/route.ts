import { z } from "zod";
import { ok, readJson, requirePermission } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { MAX_PHOTO_BYTES } from "@/modules/dcr/schema";
import { MAX_OPS_PER_BATCH } from "@/modules/sync/schema";
import { processBatch } from "@/modules/sync/service";

const batch = z.object({ ops: z.array(z.unknown()).min(1).max(MAX_OPS_PER_BATCH) });

/**
 * Replays the device's queued writes (oldest first). JSON { ops }, or multipart with an `ops` JSON
 * field plus one `file:<opId>` part per photo op. Idempotent per opId: sending a batch twice
 * changes nothing the second time. Per-op permissions are checked inside.
 */
export const POST = requirePermission([], async (req, { user, meta }) => {
  const files = new Map<string, Uint8Array>();
  let body: unknown;
  if (req.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => {
      throw new AppError("VALIDATION", "Malformed upload");
    });
    const parts: [string, File][] = [];
    form.forEach((value, name) => {
      if (name.startsWith("file:") && value instanceof File) parts.push([name.slice(5), value]);
    });
    for (const [opId, file] of parts) {
      if (file.size > MAX_PHOTO_BYTES) {
        throw new AppError("VALIDATION", "A photo is too large", { reason: "photo_too_large" });
      }
      files.set(opId, new Uint8Array(await file.arrayBuffer()));
    }
    const ops = form.get("ops");
    try {
      body = { ops: typeof ops === "string" ? JSON.parse(ops) : undefined };
    } catch {
      throw new AppError("VALIDATION", "Malformed ops");
    }
  } else {
    body = await readJson(req);
  }
  const { ops } = batch.parse(body);
  return ok({ results: await processBatch(user, ops, files, meta) });
});
