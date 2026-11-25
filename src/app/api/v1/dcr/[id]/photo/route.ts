import { ok, requirePermission } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { storage } from "@/lib/storage";
import { getDcrPhotoKey } from "@/modules/dcr/query";
import { savePhoto } from "@/modules/dcr/report";
import { MAX_PHOTO_BYTES } from "@/modules/dcr/schema";

type Params = { id: string };

/** Photo proof (multipart field "photo") for one's own open visit. */
export const POST = requirePermission<Params>(
  PERMS.dcr.create,
  async (req, { params, user, meta }) => {
    const form = await req.formData().catch(() => {
      throw new AppError("VALIDATION", "Send the photo as multipart/form-data");
    });
    const file = form.get("photo");
    if (!(file instanceof File))
      throw new AppError("VALIDATION", "Attach a photo", { field: "photo" });
    if (file.size > MAX_PHOTO_BYTES) {
      throw new AppError("VALIDATION", "Photo is too large", { reason: "photo_too_large" });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    return ok(await savePhoto(user, params.id, bytes, meta));
  },
);

/** Streams the photo to anyone who may see the visit (never a public URL). */
export const GET = requirePermission<Params>(PERMS.dcr.read, async (_req, { params, user }) => {
  const key = await getDcrPhotoKey(user, params.id);
  const file = await storage().get(key);
  if (!file) throw new AppError("NOT_FOUND", "No photo");
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
});
