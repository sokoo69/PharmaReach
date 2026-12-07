import { z } from "zod";
import { WEEKDAYS } from "@/modules/doctors/schema";

export const DOCTOR_CLASSES = ["A", "B", "C"] as const;
export type DoctorClass = (typeof DOCTOR_CLASSES)[number];

export const SETTINGS_LIMITS = {
  gpsRadiusM: { min: 20, max: 2000 },
  gpsAccuracyM: { min: 5, max: 500 },
  visitsPerMonth: { min: 0, max: 31 },
  sampleLimit: { min: 0, max: 1000 },
  sampleAlertDoctorPct: { min: 1, max: 100 },
  sampleAlertMismatchUnits: { min: 1, max: 1000 },
  lowStockUnits: { min: 0, max: 1_000_000 },
  nearExpiryDays: { min: 1, max: 365 },
} as const;

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const L = SETTINGS_LIMITS;

/** Company settings (Tenant.settings). PUT replaces the whole object. */
export const companySettingsSchema = z
  .object({
    /** DCR check-in counts only within this distance of the chamber/pharmacy. */
    gpsRadiusM: int(L.gpsRadiusM.min, L.gpsRadiusM.max),
    /** A check-in counts only when the phone reports GPS accuracy this good or better. */
    gpsAccuracyM: int(L.gpsAccuracyM.min, L.gpsAccuracyM.max),
    /** MPO must attach a photo to every DCR. */
    photoProofRequired: z.boolean(),
    /** Expected visits per doctor per month, by doctor class. */
    visitsPerMonth: z
      .object({
        A: int(L.visitsPerMonth.min, L.visitsPerMonth.max),
        B: int(L.visitsPerMonth.min, L.visitsPerMonth.max),
        C: int(L.visitsPerMonth.min, L.visitsPerMonth.max),
      })
      .strict(),
    /** Max sample units one doctor may receive per month, all products together. 0 = none. */
    sampleLimitPerDoctorPerMonth: int(L.sampleLimit.min, L.sampleLimit.max),
    /** Alert managers when a doctor's month total reaches this % of the monthly limit. */
    sampleAlertDoctorPct: int(L.sampleAlertDoctorPct.min, L.sampleAlertDoctorPct.max),
    /** Alert managers when a monthly count is off from the ledger by this many units or more. */
    sampleAlertMismatchUnits: int(L.sampleAlertMismatchUnits.min, L.sampleAlertMismatchUnits.max),
    /** Depot alert when a product's in-date units at a depot fall below this. 0 = off. */
    lowStockUnits: int(L.lowStockUnits.min, L.lowStockUnits.max),
    /** Depot alert for batches with stock expiring within this many days. */
    nearExpiryDays: int(L.nearExpiryDays.min, L.nearExpiryDays.max),
    /** A first check-in after this Dhaka time ("HH:mm") marks the day late. */
    lateAfter: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "invalid_time"),
    /** Weekly days off: not counted as absent or as leave days. */
    weeklyOff: z
      .array(z.enum(WEEKDAYS))
      .max(6)
      .transform((d) => WEEKDAYS.filter((w) => d.includes(w))),
  })
  .strict();
export type CompanySettings = z.output<typeof companySettingsSchema>;

export const DEFAULT_SETTINGS: CompanySettings = {
  gpsRadiusM: 100,
  gpsAccuracyM: 50,
  photoProofRequired: false,
  visitsPerMonth: { A: 4, B: 2, C: 1 },
  sampleLimitPerDoctorPerMonth: 10,
  sampleAlertDoctorPct: 80,
  sampleAlertMismatchUnits: 3,
  lowStockUnits: 50,
  nearExpiryDays: 90,
  lateAfter: "10:00",
  weeklyOff: ["FRI"],
};

const shape = companySettingsSchema.shape;
const visits = shape.visitsPerMonth.shape;
const D = DEFAULT_SETTINGS;

/**
 * Reads stored JSON leniently: a missing or invalid field falls back to its default on its own, so
 * old rows and new fields never break readers. Unknown keys are dropped.
 */
const storedSettingsSchema = z
  .object({
    gpsRadiusM: shape.gpsRadiusM.catch(D.gpsRadiusM),
    gpsAccuracyM: shape.gpsAccuracyM.catch(D.gpsAccuracyM),
    photoProofRequired: shape.photoProofRequired.catch(D.photoProofRequired),
    visitsPerMonth: z
      .object({
        A: visits.A.catch(D.visitsPerMonth.A),
        B: visits.B.catch(D.visitsPerMonth.B),
        C: visits.C.catch(D.visitsPerMonth.C),
      })
      .catch(D.visitsPerMonth),
    sampleLimitPerDoctorPerMonth: shape.sampleLimitPerDoctorPerMonth.catch(
      D.sampleLimitPerDoctorPerMonth,
    ),
    sampleAlertDoctorPct: shape.sampleAlertDoctorPct.catch(D.sampleAlertDoctorPct),
    sampleAlertMismatchUnits: shape.sampleAlertMismatchUnits.catch(D.sampleAlertMismatchUnits),
    lowStockUnits: shape.lowStockUnits.catch(D.lowStockUnits),
    nearExpiryDays: shape.nearExpiryDays.catch(D.nearExpiryDays),
    lateAfter: shape.lateAfter.catch(D.lateAfter),
    weeklyOff: shape.weeklyOff.catch(D.weeklyOff),
  })
  .catch(D);

export function parseStoredSettings(raw: unknown): CompanySettings {
  return storedSettingsSchema.parse(raw ?? {});
}
