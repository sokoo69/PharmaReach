import { z } from "zod";
import type { SessionUser } from "@/lib/api";
import { dayToDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { LatLng } from "@/lib/geo";
import { getTerritoryScope, territoryWhere } from "@/modules/assignments/scope";
import { chamberSchema } from "@/modules/doctors/schema";
import { nearest, type Fix } from "./rules";
import type { CheckInInput } from "./schema";

const chambersOf = z.array(chamberSchema.extend({ id: z.string() })).catch([]);
const REPEAT_WINDOW_DAYS = 90;

/** Another check-in/out of this MPO at exactly these coordinates (recent window), if any. */
export async function repeatedCoordsOf(
  mpoId: string,
  p: LatLng,
  exceptId?: string,
): Promise<string | null> {
  const hit = await db.dcr.findFirst({
    where: {
      mpoId,
      NOT: exceptId ? { id: exceptId } : undefined,
      checkInAt: { gte: new Date(Date.now() - REPEAT_WINDOW_DAYS * 24 * 3600 * 1000) },
      OR: [
        { checkInLat: p.lat, checkInLng: p.lng },
        { checkOutLat: p.lat, checkOutLng: p.lng },
      ],
    },
    select: { id: true },
    orderBy: { checkInAt: "desc" },
  });
  return hit?.id ?? null;
}

/** Where the visit is measured against: the chosen (or nearest) chamber, or the pharmacy. */
export async function resolveTarget(user: SessionUser, input: CheckInInput, fix: Fix) {
  const scope = territoryWhere(await getTerritoryScope(user));
  if (input.doctorId) {
    const doctor = await db.doctor.findFirst({
      where: { id: input.doctorId, deletedAt: null, ...scope },
      select: { id: true, chambers: true },
    });
    if (!doctor) throw new AppError("NOT_FOUND", "Doctor not found");
    const chambers = chambersOf.parse(doctor.chambers);
    const chamber = input.chamberId
      ? chambers.find((c) => c.id === input.chamberId)
      : nearest(fix, chambers);
    if (!chamber) {
      throw new AppError("VALIDATION", "This doctor has no chamber location", {
        reason: "no_location",
      });
    }
    return {
      doctorId: doctor.id,
      pharmacyId: null,
      chamberId: chamber.id,
      place: { lat: chamber.lat, lng: chamber.lng },
    };
  }
  const pharmacy = await db.pharmacy.findFirst({
    where: { id: input.pharmacyId, deletedAt: null, ...scope },
    select: { id: true, lat: true, lng: true },
  });
  if (!pharmacy) throw new AppError("NOT_FOUND", "Pharmacy not found");
  return {
    doctorId: null,
    pharmacyId: pharmacy.id,
    chamberId: null,
    place: { lat: pharmacy.lat, lng: pharmacy.lng },
  };
}

/** Today's plan item for this target: the given one (checked) or the first matching one. */
export async function resolvePlanItem(
  userId: string,
  target: { doctorId: string | null; pharmacyId: string | null },
  planItemId: string | undefined,
  /** Dhaka day of the visit (an offline visit synced later keeps its own day). */
  day: string,
): Promise<string | null> {
  const today = day;
  const item = await db.tourPlanItem.findFirst({
    where: {
      ...(planItemId ? { id: planItemId } : {}),
      date: dayToDate(today),
      plan: { ownerId: userId, month: today.slice(0, 7) },
      doctorId: target.doctorId,
      pharmacyId: target.pharmacyId,
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (planItemId && !item) {
    throw new AppError("VALIDATION", "Not one of today's plan items for this visit", {
      reason: "plan_item_mismatch",
    });
  }
  return item?.id ?? null;
}
