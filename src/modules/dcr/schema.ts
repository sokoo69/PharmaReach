import { z } from "zod";

/** A position as the phone reported it (Geolocation API). */
const fix = {
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Radius of 68% confidence, metres. 0 never comes from real GPS (mock-location signal). */
  accuracyM: z.number().min(0).max(100_000),
};

export const checkInSchema = z
  .object({
    /** Client-generated; repeating it returns the same visit (double taps, retries, offline queue). */
    clientUuid: z.uuid(),
    doctorId: z.string().min(1).max(40).optional(),
    /** Which chamber of the doctor; the nearest one is used when omitted. */
    chamberId: z.string().min(1).max(40).optional(),
    pharmacyId: z.string().min(1).max(40).optional(),
    /** Today's plan item; found automatically when omitted. */
    planItemId: z.string().min(1).max(40).optional(),
    deviceId: z.string().min(1).max(64).optional(),
    ...fix,
  })
  .refine((v) => Boolean(v.doctorId) !== Boolean(v.pharmacyId), {
    message: "one_target",
    path: ["doctorId"],
  });
export type CheckInInput = z.input<typeof checkInSchema>;

export const checkOutSchema = z.object(fix);
export type CheckOutInput = z.input<typeof checkOutSchema>;

/** Why a check-in is not valid. */
export const INVALID_REASONS = ["OUTSIDE_RADIUS", "LOW_ACCURACY"] as const;
export type InvalidReason = (typeof INVALID_REASONS)[number];

export type FixSignals = {
  accuracyM: number;
  /** accuracy reported as 0 (or less): a mock-location signal. */
  zeroAccuracy: boolean;
  /** Exact same lat/lng as another check-in/out of this MPO: Dcr id it repeats, else null. */
  repeatedCoordsOf: string | null;
};

/** Stored in Dcr.flags. Signals do not change validity; fake-visit detection reads them later. */
export type DcrFlags = {
  /** Judged with the company rules in force at check-in (kept so later setting changes don't rewrite history). */
  checkIn: FixSignals & {
    reasons: InvalidReason[];
    rules: { radiusM: number; maxAccuracyM: number };
  };
  checkOut?: FixSignals & {
    /** Check-out at exactly the check-in coordinates. */
    sameAsCheckIn: boolean;
    outsideRadius: boolean;
  };
};

const signals = z.object({
  accuracyM: z.number(),
  zeroAccuracy: z.boolean(),
  repeatedCoordsOf: z.string().nullable(),
});
/** Lenient reader for stored flags (old or partial rows read as "no signals"). */
export const dcrFlagsSchema = z
  .object({
    checkIn: signals.extend({
      reasons: z.array(z.enum(INVALID_REASONS)),
      rules: z.object({ radiusM: z.number(), maxAccuracyM: z.number() }),
    }),
    checkOut: signals.extend({ sameAsCheckIn: z.boolean(), outsideRadius: z.boolean() }).optional(),
  })
  .catch({
    checkIn: {
      accuracyM: 0,
      zeroAccuracy: false,
      repeatedCoordsOf: null,
      reasons: [],
      rules: { radiusM: 0, maxAccuracyM: 0 },
    },
  });

export type VisitDto = {
  id: string;
  clientUuid: string;
  target: { kind: "DOCTOR" | "PHARMACY"; id: string; name: string; place: string };
  planItemId: string | null;
  checkInAt: string;
  checkOutAt: string | null;
  valid: boolean;
  distanceM: number | null;
  checkOutDistanceM: number | null;
  flags: DcrFlags;
  /** The rules the visit was judged by, so the UI can explain "230 m away (limit 100 m)". */
  rules: { radiusM: number; maxAccuracyM: number };
};

export type TodayVisits = { open: VisitDto | null; visits: VisitDto[] };
