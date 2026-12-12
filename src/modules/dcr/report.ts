import { randomUUID } from "node:crypto";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sniffImageType, storage } from "@/lib/storage";
import { validateSampleDraft } from "@/modules/samples/issue";
import { getCompanySettings } from "@/modules/settings/service";
import { assessVisit } from "@/modules/visit-risk/assess";
import { MAX_PHOTO_BYTES, dcrFlagsSchema, type DcrFlags, type reportSchema } from "./schema";
import type { z } from "zod";

type ReportData = z.output<typeof reportSchema>;

/** The caller's own visit that is still open (not checked out). Others read as NOT_FOUND. */
async function findOpenOwn(user: SessionUser, id: string) {
  const visit = await db.dcr.findFirst({
    where: { id, mpoId: user.id },
    select: {
      id: true,
      checkOutAt: true,
      doctorId: true,
      photoUrl: true,
      photoAt: true,
      reportUpdatedAt: true,
      checkInAt: true,
      flags: true,
    },
  });
  if (!visit) throw new AppError("NOT_FOUND", "Visit not found");
  if (visit.checkOutAt) {
    throw new AppError("CONFLICT", "This visit is checked out; its report is locked", {
      reason: "visit_closed",
    });
  }
  return visit;
}

/**
 * Saves products detailed (doctor visits), the doctor's responses and notes. Replaces the report.
 * Last write wins by device time: an older queued edit arriving after a newer one is ignored.
 */
export async function saveReport(
  user: SessionUser,
  id: string,
  data: ReportData,
  meta: RequestMeta,
  at: Date = new Date(),
): Promise<{ superseded: boolean }> {
  const visit = await findOpenOwn(user, id);
  if (visit.reportUpdatedAt && at < visit.reportUpdatedAt) return { superseded: true };
  if (!visit.doctorId && data.products.length) {
    throw new AppError("VALIDATION", "Products are recorded on doctor visits only", {
      reason: "products_doctor_only",
    });
  }
  await validateSampleDraft(user, visit.doctorId, data.samples, visit.checkInAt, id);
  const ids = data.products.map((p) => p.productId);
  const found = await db.product.count({ where: { id: { in: ids }, deletedAt: null } });
  if (found !== ids.length) {
    throw new AppError("VALIDATION", "Unknown product", { reason: "unknown_product" });
  }
  await db.$transaction(async (tx) => {
    await tx.dcrProduct.deleteMany({ where: { dcrId: id } });
    await tx.dcrProduct.createMany({
      data: data.products.map((p) => ({
        dcrId: id,
        productId: p.productId,
        detailed: p.detailed,
        response: p.response ?? null,
        feedback: p.feedback || null,
      })),
    });
    await tx.dcrSample.deleteMany({ where: { dcrId: id } });
    await tx.dcrSample.createMany({
      data: data.samples.map((s) => ({ dcrId: id, batchId: s.batchId, qty: s.qty })),
    });
    await tx.dcr.update({
      where: { id },
      data: { notes: data.notes || null, reportUpdatedAt: at },
    });
  });
  await audit(user, meta, {
    entity: "Dcr",
    entityId: id,
    action: "dcr.report",
    after: { products: data.products, samples: data.samples, notes: data.notes ?? null },
  });
  return { superseded: false };
}

/**
 * Photo proof for an open visit. The phone stamps the Dhaka date/time onto the image; the server
 * records its own receive time (photoAt), checks the real file type and size, and replaces any
 * earlier photo of the visit.
 */
export async function savePhoto(
  user: SessionUser,
  id: string,
  bytes: Uint8Array,
  meta: RequestMeta,
  /** When the photo was taken (device time from the queue); the latest photo wins. */
  takenAt: Date = new Date(),
  /** The picture file's own time, when the phone gave one. */
  fileAt?: string,
): Promise<{ at: string }> {
  const visit = await findOpenOwn(user, id);
  if (visit.photoAt && takenAt < visit.photoAt) return { at: visit.photoAt.toISOString() };
  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    throw new AppError("VALIDATION", "Photo is too large", { reason: "photo_too_large" });
  }
  const type = sniffImageType(bytes);
  if (!type) throw new AppError("VALIDATION", "Not an image", { reason: "photo_type" });

  const ext = type.split("/")[1];
  const key = `${user.tenantId}/dcr/${id}-${randomUUID()}.${ext}`;
  await storage().put(key, bytes, type);
  const at = takenAt;
  await db.dcr.update({
    where: { id },
    data: {
      photoUrl: key,
      photoAt: at,
      flags: {
        ...dcrFlagsSchema.parse(visit.flags),
        // A retake without a file time must not keep the old picture's.
        photo: fileAt ? { fileAt } : undefined,
      } satisfies DcrFlags,
    },
  });
  if (visit.photoUrl)
    await storage()
      .delete(visit.photoUrl)
      .catch(() => undefined);
  await audit(user, meta, {
    entity: "Dcr",
    entityId: id,
    action: "dcr.photo",
    after: {
      photoAt: at.toISOString(),
      fileAt: fileAt ?? null,
      bytes: bytes.byteLength,
      type,
    },
  });
  await assessVisit(id);
  return { at: at.toISOString() };
}

/** Check-out guard: when the company requires photo proof, an open visit needs one first. */
export async function assertPhotoIfRequired(photoKey: string | null): Promise<void> {
  if (photoKey) return;
  const settings = await getCompanySettings();
  if (settings.photoProofRequired) {
    throw new AppError("VALIDATION", "Take a photo before checking out", {
      reason: "photo_required",
    });
  }
}
