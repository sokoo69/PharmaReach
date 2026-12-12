import { dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { dcrFlagsSchema } from "@/modules/dcr/schema";
import { deviceKeyOf } from "@/modules/devices/login";
import { notify } from "@/modules/notifications/notify";
import { managerOf } from "@/modules/notifications/recipients";
import { FLAG_FROM, HIGH_FROM, scoreOf, signalsOf, type VisitFacts } from "./rules";

const DAY_MS = 24 * 3600 * 1000;
/** Check-ins further apart than this say nothing about travel. */
const PREVIOUS_WITHIN_MS = DAY_MS;
const SHARED_WITHIN_MS = 30 * DAY_MS;

const select = {
  id: true,
  mpoId: true,
  checkInAt: true,
  checkInLat: true,
  checkInLng: true,
  checkInAccuracyM: true,
  checkOutAt: true,
  distanceM: true,
  deviceId: true,
  photoAt: true,
  flags: true,
  mpo: { select: { name: true } },
  doctor: { select: { name: true } },
  pharmacy: { select: { name: true } },
} satisfies Prisma.DcrSelect;
type Visit = Prisma.DcrGetPayload<{ select: typeof select }>;

const pointOf = (
  v: Pick<Visit, "checkInAt" | "checkInLat" | "checkInLng" | "checkInAccuracyM">,
) => ({
  lat: v.checkInLat,
  lng: v.checkInLng,
  at: v.checkInAt,
  accuracyM: v.checkInAccuracyM,
});

/**
 * Whose phone sent the check-in. Lending a phone counts against the borrower, not the owner: the
 * person it is registered to is "shared" only when it is also registered to the other user.
 */
async function deviceFact(v: Visit): Promise<VisitFacts["device"]> {
  const key = deviceKeyOf(v.deviceId);
  const own = await db.device.findMany({
    where: { userId: v.mpoId },
    select: { deviceKey: true, status: true },
  });
  // A replaced or locked phone was this person's when an offline visit was made.
  const registered = own.some((d) => d.deviceKey === key && d.status !== "PENDING");
  if (v.deviceId) {
    const other = await db.dcr.findFirst({
      where: {
        deviceId: v.deviceId,
        mpoId: { not: v.mpoId },
        checkInAt: { gte: new Date(v.checkInAt.getTime() - SHARED_WITHIN_MS) },
        ...(registered && key
          ? { mpo: { devices: { some: { deviceKey: key, status: "ACTIVE" } } } }
          : {}),
      },
      select: { id: true },
    });
    if (other) return "shared";
  }
  if (registered || !own.length) return "ok"; // or nothing registered to compare with
  return v.deviceId ? "unknown" : "missing";
}

async function factsOf(v: Visit): Promise<VisitFacts> {
  const flags = dcrFlagsSchema.parse(v.flags);
  const [previous, device] = await Promise.all([
    db.dcr.findFirst({
      where: {
        mpoId: v.mpoId,
        id: { not: v.id },
        checkInAt: {
          lt: v.checkInAt,
          gte: new Date(v.checkInAt.getTime() - PREVIOUS_WITHIN_MS),
        },
      },
      select: {
        id: true,
        checkInAt: true,
        checkInLat: true,
        checkInLng: true,
        checkInAccuracyM: true,
      },
      orderBy: { checkInAt: "desc" },
    }),
    deviceFact(v),
  ]);
  return {
    checkIn: pointOf(v),
    checkOutAt: v.checkOutAt,
    distanceM: v.distanceM,
    radiusM: flags.checkIn.rules.radiusM,
    previous: previous && { ...pointOf(previous), id: previous.id },
    zeroAccuracy: flags.checkIn.zeroAccuracy || Boolean(flags.checkOut?.zeroAccuracy),
    repeatedCoords: Boolean(flags.checkIn.repeatedCoordsOf || flags.checkOut?.repeatedCoordsOf),
    sameInOut: Boolean(flags.checkOut?.sameAsCheckIn),
    photoAt: flags.photo ? new Date(flags.photo.fileAt) : v.photoAt,
    device,
  };
}

async function assess(v: Visit): Promise<void> {
  const signals = signalsOf(await factsOf(v)).sort((a, b) => b.points - a.points);
  const score = scoreOf(signals);
  // Only a flag nobody has decided on changes; a manager's decision stands.
  const open = { dcrId: v.id, status: "PENDING" } as const;
  if (score < FLAG_FROM) {
    await db.visitRisk.deleteMany({ where: open });
    return;
  }
  const updated = await db.visitRisk.updateMany({ where: open, data: { score, signals } });
  if (!updated.count) {
    if (await db.visitRisk.findFirst({ where: { dcrId: v.id }, select: { id: true } })) return;
    await db.visitRisk.create({ data: { dcrId: v.id, score, signals } }).catch((err: unknown) => {
      // A request running at the same time stored it first.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    });
  }
  if (score >= HIGH_FROM) {
    await notify({
      type: "visit.flagged",
      to: async () => [await managerOf(v.mpoId)],
      params: {
        name: v.mpo.name,
        place: v.doctor?.name ?? v.pharmacy?.name ?? "",
        day: dhakaDate(v.checkInAt),
      },
      dedupeKey: `visit.flagged:${v.id}`,
    });
  }
}

/**
 * Scores a visit after its check-in, photo or check-out. The visit is already saved, so this never
 * throws: a failure is logged and the MPO is not held up.
 */
export async function assessVisit(dcrId: string): Promise<void> {
  try {
    const visit = await db.dcr.findFirst({ where: { id: dcrId }, select });
    if (!visit) return;
    await assess(visit);
    // A visit that came in late from the offline queue is a new "previous" for the one after it.
    if (dcrFlagsSchema.parse(visit.flags).sync) {
      const next = await db.dcr.findFirst({
        where: {
          mpoId: visit.mpoId,
          checkInAt: {
            gt: visit.checkInAt,
            lte: new Date(visit.checkInAt.getTime() + PREVIOUS_WITHIN_MS),
          },
        },
        select,
        orderBy: { checkInAt: "asc" },
      });
      if (next) await assess(next);
    }
  } catch (err) {
    console.error("visit risk failed", err);
  }
}
