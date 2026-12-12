import { z } from "zod";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { publishLive } from "@/lib/live";
import { recordAttendance } from "@/modules/attendance/service";
import type { LatLng } from "@/lib/geo";
import { Prisma } from "@/generated/prisma/client";
import { chamberSchema } from "@/modules/doctors/schema";
import { getCompanySettings } from "@/modules/settings/service";
import { repeatedCoordsOf, resolvePlanItem, resolveTarget } from "./lookup";
import { raiseDoctorExcess } from "@/modules/samples/alerts";
import { issueForVisit } from "@/modules/samples/issue";
import { assessVisit } from "@/modules/visit-risk/assess";
import { assertPhotoIfRequired } from "./report";
import { evaluateFix, sameCoords, type Fix, type GpsRules } from "./rules";
import {
  dcrFlagsSchema,
  type CheckInInput,
  type DcrFlags,
  type TodayVisits,
  type VisitDto,
} from "./schema";

const chambersOf = z.array(chamberSchema.extend({ id: z.string() })).catch([]);

const select = {
  id: true,
  clientUuid: true,
  mpoId: true,
  doctorId: true,
  pharmacyId: true,
  chamberId: true,
  planItemId: true,
  checkInAt: true,
  checkInLat: true,
  checkInLng: true,
  checkOutAt: true,
  valid: true,
  distanceM: true,
  checkOutDistanceM: true,
  flags: true,
  photoUrl: true,
  doctor: { select: { name: true, chambers: true } },
  pharmacy: { select: { name: true, address: true, lat: true, lng: true } },
} satisfies Prisma.DcrSelect;
type Row = Prisma.DcrGetPayload<{ select: typeof select }>;

function toDto(r: Row): VisitDto {
  const flags = dcrFlagsSchema.parse(r.flags);
  const chamber = r.doctor
    ? chambersOf.parse(r.doctor.chambers).find((c) => c.id === r.chamberId)
    : undefined;
  return {
    id: r.id,
    clientUuid: r.clientUuid,
    target: r.doctor
      ? { kind: "DOCTOR", id: r.doctorId!, name: r.doctor.name, place: chamber?.name ?? "" }
      : {
          kind: "PHARMACY",
          id: r.pharmacyId!,
          name: r.pharmacy?.name ?? "",
          place: r.pharmacy?.address ?? "",
        },
    planItemId: r.planItemId,
    checkInAt: r.checkInAt.toISOString(),
    checkOutAt: r.checkOutAt?.toISOString() ?? null,
    valid: r.valid,
    distanceM: r.distanceM,
    checkOutDistanceM: r.checkOutDistanceM,
    flags,
    rules: flags.checkIn.rules,
  };
}

async function gpsRules(): Promise<GpsRules> {
  const s = await getCompanySettings();
  return { radiusM: s.gpsRadiusM, maxAccuracyM: s.gpsAccuracyM };
}

const startOfToday = () => dhakaDayStart(dhakaDate(new Date()));

/** Marks a write that reached the server well after it happened (from the offline queue). */
function lateSignal(at: Date): Pick<DcrFlags, "sync"> {
  const delayMs = Date.now() - at.getTime();
  return delayMs > 2 * 60 * 1000
    ? { sync: { receivedAt: new Date().toISOString(), delayMin: Math.round(delayMs / 60000) } }
    : {};
}

/** Server id of one's own visit from the check-in's clientUuid (queued writes refer to that). */
export async function visitIdByClientUuid(user: SessionUser, clientUuid: string): Promise<string> {
  const visit = await db.dcr.findFirst({
    where: { clientUuid, mpoId: user.id },
    select: { id: true },
  });
  if (!visit) {
    throw new AppError("NOT_FOUND", "The visit for this change was not recorded", {
      reason: "visit_missing",
    });
  }
  return visit.id;
}

/**
 * GPS check-in. The server decides: target from its own data (in the MPO's territory scope),
 * distance with haversine, validity from the company radius + accuracy rules, time = server time.
 * Idempotent on clientUuid; one open visit per MPO per day.
 */
export async function checkIn(
  user: SessionUser,
  input: CheckInInput,
  meta: RequestMeta,
  /** When it happened: now for live calls, device time (already window-checked) from the queue. */
  at: Date = new Date(),
): Promise<VisitDto> {
  const day = dhakaDate(at);
  const existing = await db.dcr.findFirst({ where: { clientUuid: input.clientUuid }, select });
  if (existing) {
    if (existing.mpoId !== user.id) throw new AppError("CONFLICT", "Duplicate request id");
    return toDto(existing);
  }
  const open = await db.dcr.findFirst({
    where: {
      mpoId: user.id,
      checkOutAt: null,
      checkInAt: { gte: dhakaDayStart(day), lt: dhakaDayEnd(day) },
    },
    select: { id: true },
  });
  if (open) {
    throw new AppError("CONFLICT", "Check out of the current visit first", {
      reason: "open_visit",
      openId: open.id,
    });
  }

  const fix: Fix = { lat: input.lat, lng: input.lng, accuracyM: input.accuracyM };
  const target = await resolveTarget(user, input, fix);
  const [rules, planItemId, repeated] = await Promise.all([
    gpsRules(),
    resolvePlanItem(user.id, target, input.planItemId, day),
    repeatedCoordsOf(user.id, fix),
  ]);
  const result = evaluateFix(fix, target.place, rules);
  const flags: DcrFlags = {
    checkIn: {
      accuracyM: fix.accuracyM,
      zeroAccuracy: result.zeroAccuracy,
      repeatedCoordsOf: repeated,
      reasons: result.reasons,
      rules,
    },
    ...lateSignal(at),
  };

  let row: Row;
  try {
    row = await db.dcr.create({
      data: {
        clientUuid: input.clientUuid,
        mpoId: user.id,
        doctorId: target.doctorId,
        pharmacyId: target.pharmacyId,
        chamberId: target.chamberId,
        planItemId,
        checkInAt: at,
        checkInLat: fix.lat,
        checkInLng: fix.lng,
        checkInAccuracyM: fix.accuracyM,
        distanceM: result.distanceM,
        valid: result.valid,
        deviceId: input.deviceId ?? null,
        flags,
      },
      select,
    });
  } catch (err) {
    // A concurrent retry with the same clientUuid won: return that visit.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const again = await db.dcr.findFirst({
        where: { clientUuid: input.clientUuid, mpoId: user.id },
        select,
      });
      if (again) return toDto(again);
    }
    throw err;
  }
  await recordAttendance(user.id, at, row.id);
  await audit(user, meta, {
    entity: "Dcr",
    entityId: row.id,
    action: "dcr.check_in",
    after: {
      doctorId: target.doctorId,
      pharmacyId: target.pharmacyId,
      planItemId,
      distanceM: result.distanceM,
      valid: result.valid,
      flags,
    },
  });
  await assessVisit(row.id);
  void publishLive(user.tenantId, {
    type: "dcr.check_in",
    mpoId: user.id,
    dcrId: row.id,
    at: at.toISOString(),
  });
  return toDto(row);
}

/** Records where the MPO left. Validity is decided at check-in; check-out adds signals only. */
export async function checkOut(
  user: SessionUser,
  id: string,
  fix: Fix,
  meta: RequestMeta,
  at: Date = new Date(),
): Promise<VisitDto> {
  const visit = await db.dcr.findFirst({ where: { id, mpoId: user.id }, select });
  if (!visit) throw new AppError("NOT_FOUND", "Visit not found");
  if (visit.checkOutAt) return toDto(visit); // repeated tap / retry
  if (at < visit.checkInAt) {
    throw new AppError("CONFLICT", "Check-out is earlier than check-in", { reason: "time_order" });
  }
  await assertPhotoIfRequired(visit.photoUrl);

  const flags = dcrFlagsSchema.parse(visit.flags);
  const place: LatLng | null = visit.pharmacy
    ? { lat: visit.pharmacy.lat, lng: visit.pharmacy.lng }
    : (chambersOf.parse(visit.doctor?.chambers).find((c) => c.id === visit.chamberId) ?? null);
  const result = place ? evaluateFix(fix, place, flags.checkIn.rules) : null;
  const next: DcrFlags = {
    ...flags,
    checkOut: {
      accuracyM: fix.accuracyM,
      zeroAccuracy: !(fix.accuracyM > 0),
      repeatedCoordsOf: await repeatedCoordsOf(user.id, fix, visit.id),
      sameAsCheckIn: sameCoords(fix, { lat: visit.checkInLat, lng: visit.checkInLng }),
      outsideRadius: result ? !result.withinRadius : false,
    },
  };
  // Read before the transaction (see samples/issue.ts).
  const settings = await getCompanySettings();
  const sampleLimit = settings.sampleLimitPerDoctorPerMonth;
  // Check-out and the sample issue succeed or fail together.
  const { moved, issued } = await db.$transaction(async (tx) => {
    const moved = await tx.dcr.updateMany({
      where: { id, mpoId: user.id, checkOutAt: null },
      data: {
        checkOutAt: at,
        checkOutLat: fix.lat,
        checkOutLng: fix.lng,
        checkOutAccuracyM: fix.accuracyM,
        checkOutDistanceM: result?.distanceM ?? null,
        flags: next,
      },
    });
    // Only the request that closed the visit writes the ledger (a racing retry writes nothing).
    const issued = moved.count
      ? await issueForVisit(
          tx,
          user,
          { id, doctorId: visit.doctorId, checkInAt: visit.checkInAt },
          sampleLimit,
        )
      : 0;
    return { moved, issued };
  });
  const after = await db.dcr.findFirstOrThrow({ where: { id }, select });
  if (moved.count) {
    await audit(user, meta, {
      entity: "Dcr",
      entityId: id,
      action: "dcr.check_out",
      before: { checkOutAt: null },
      after: {
        checkOutAt: after.checkOutAt,
        checkOutDistanceM: after.checkOutDistanceM,
        checkOut: next.checkOut,
        samplesIssued: issued,
      },
    });
  }
  if (issued && visit.doctorId) {
    // Alerts are advisory: the check-out is already committed, so a failure here must not undo it.
    await raiseDoctorExcess(user.id, visit.doctorId, visit.checkInAt, settings).catch((err) =>
      console.error("sample alert failed", err),
    );
  }
  if (moved.count) await assessVisit(id);
  void publishLive(user.tenantId, {
    type: "dcr.check_out",
    mpoId: user.id,
    dcrId: id,
    at: new Date().toISOString(),
  });
  return toDto(after);
}

/** The MPO's visits today (Dhaka), newest first, and the one still open. */
export async function getTodayVisits(user: SessionUser): Promise<TodayVisits> {
  const rows = await db.dcr.findMany({
    where: { mpoId: user.id, checkInAt: { gte: startOfToday() } },
    select,
    orderBy: { checkInAt: "desc" },
  });
  const visits = rows.map(toDto);
  return { open: visits.find((v) => !v.checkOutAt) ?? null, visits };
}
