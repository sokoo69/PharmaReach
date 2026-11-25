import { z } from "zod";

export const DOCTOR_CLASSES = ["A", "B", "C"] as const;
export type DoctorClass = (typeof DOCTOR_CLASSES)[number];

export const SETTINGS_LIMITS = {
  gpsRadiusM: { min: 20, max: 2000 },
  gpsAccuracyM: { min: 5, max: 500 },
  visitsPerMonth: { min: 0, max: 31 },
  sampleLimit: { min: 0, max: 1000 },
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
  })
  .strict();
export type CompanySettings = z.output<typeof companySettingsSchema>;

export const DEFAULT_SETTINGS: CompanySettings = {
  gpsRadiusM: 100,
  gpsAccuracyM: 50,
  photoProofRequired: false,
  visitsPerMonth: { A: 4, B: 2, C: 1 },
  sampleLimitPerDoctorPerMonth: 10,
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
  })
  .catch(D);

export function parseStoredSettings(raw: unknown): CompanySettings {
  return storedSettingsSchema.parse(raw ?? {});
}
