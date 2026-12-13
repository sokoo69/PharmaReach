import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { MAX_PAGE, queryFlag } from "@/lib/pagination";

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

/** Stored in Dcr.flags. Signals do not change validity; src/modules/visit-risk scores them. */
export type DcrFlags = {
  /** Judged with the company rules in force at check-in (kept so later setting changes don't rewrite history). */
  checkIn: FixSignals & {
    reasons: InvalidReason[];
    rules: { radiusM: number; maxAccuracyM: number };
  };
  /** Present when the write reached the server late (queued offline). */
  sync?: { receivedAt: string; delayMin: number };
  /** The picture file's own time, as the phone gave it (an old picture is a fake-visit signal). */
  photo?: { fileAt: string };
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
    sync: z.object({ receivedAt: z.string(), delayMin: z.number() }).optional(),
    photo: z.object({ fileAt: z.iso.datetime({ offset: true }) }).optional(),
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

// ---- Report (after check-in) ----

export const DCR_RESPONSES = ["POSITIVE", "NEUTRAL", "NEGATIVE"] as const;
export type DcrResponse = (typeof DCR_RESPONSES)[number];
export const MAX_REPORT_PRODUCTS = 20;
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/** Replaces the report of an open visit. Products are for doctor visits only. */
export const reportSchema = z.object({
  products: z
    .array(
      z.object({
        productId: z.string().min(1).max(40),
        detailed: z.boolean().default(true),
        response: z.enum(DCR_RESPONSES).nullish(),
        feedback: z.string().trim().max(500).nullish(),
      }),
    )
    .max(MAX_REPORT_PRODUCTS)
    .refine((list) => new Set(list.map((p) => p.productId)).size === list.length, {
      message: "duplicate_product",
    }),
  notes: z.string().trim().max(2000).nullish(),
  /** Samples to give (doctor visits). Issued from the MPO's stock at check-out. */
  samples: z
    .array(z.object({ batchId: z.string().min(1).max(40), qty: z.number().int().min(1).max(1000) }))
    .max(MAX_REPORT_PRODUCTS)
    .refine((list) => new Set(list.map((s) => s.batchId)).size === list.length, {
      message: "duplicate_batch",
    })
    .default([]),
});
export type ReportInput = z.input<typeof reportSchema>;

export type ReportSample = {
  batchId: string;
  batchNo: string;
  product: { id: string; name: string };
  qty: number;
  /** Written to the sample ledger (at check-out). */
  issued: boolean;
};

export type ReportProduct = {
  productId: string;
  code: string;
  name: string;
  detailed: boolean;
  response: DcrResponse | null;
  feedback: string | null;
};

export type DcrDetail = VisitDto & {
  mpo: { id: string; name: string };
  target: VisitDto["target"] & {
    territoryCode: string;
    doctorClass: "A" | "B" | "C" | null;
    specialty: string | null;
  };
  checkIn: { lat: number; lng: number; accuracyM: number };
  checkOut: { lat: number; lng: number; accuracyM: number | null } | null;
  /** Minutes between check-in and check-out. */
  durationMin: number | null;
  /** The tour plan item this visit fulfils (its planned day). */
  plan: { itemId: string; date: string } | null;
  products: ReportProduct[];
  samples: ReportSample[];
  notes: string | null;
  photo: { at: string } | null;
  /** Own visit, still open: the report can be changed. */
  editable: boolean;
};

// ---- Lists ----

const day = z.string().refine(isIsoDay, { message: "invalid_date" });
const bool = queryFlag.optional();

export const dcrListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  from: day.optional(),
  to: day.optional(),
  userId: z.string().max(40).optional(),
  kind: z.enum(["DOCTOR", "PHARMACY"]).optional(),
  valid: bool,
  planned: bool,
  q: z.string().trim().max(100).optional(),
});
export type DcrListQuery = z.output<typeof dcrListQuerySchema>;

export type DcrListItem = {
  id: string;
  checkInAt: string;
  checkOutAt: string | null;
  mpo: string;
  target: { kind: "DOCTOR" | "PHARMACY"; name: string; territoryCode: string };
  valid: boolean;
  planned: boolean;
  productCount: number;
  hasPhoto: boolean;
  /** Any mock-location signal. */
  flagged: boolean;
};

export type DailyReport = {
  mpo: { id: string; name: string };
  date: string;
  summary: {
    calls: number;
    doctorCalls: number;
    pharmacyCalls: number;
    valid: number;
    invalid: number;
    planned: number;
    unplanned: number;
    /** Planned calls for the day (tour plan), visited or not. */
    plannedForDay: number;
    productsDetailed: number;
    firstCheckIn: string | null;
    lastCheckOut: string | null;
    /** Sum of visit durations. */
    visitMinutes: number;
  };
  calls: DcrDetail[];
};
