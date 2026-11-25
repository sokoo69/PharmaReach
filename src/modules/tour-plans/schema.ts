import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import type { DoctorClass, Weekday } from "@/modules/doctors/schema";

export type TourPlanStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "invalid_month" });

export const MAX_ITEMS_PER_DAY = 30;
export const MAX_ITEMS = 600;

const itemSchema = z
  .object({
    date: z.string().refine(isIsoDay, { message: "invalid_date" }),
    doctorId: z.string().min(1).max(40).nullish(),
    pharmacyId: z.string().min(1).max(40).nullish(),
  })
  .refine((i) => Boolean(i.doctorId) !== Boolean(i.pharmacyId), { message: "one_target" });

/** Full replacement of a draft's items. Duplicates (same day + target) are dropped. */
export const savePlanSchema = z.object({ items: z.array(itemSchema).max(MAX_ITEMS) });
export type SavePlanInput = z.input<typeof savePlanSchema>;

export type PlanItem = { date: string; doctorId: string | null; pharmacyId: string | null };

export type FrequencyWarning = {
  doctorId: string;
  name: string;
  doctorClass: DoctorClass;
  required: number;
  planned: number;
};

export type TourPlanDto = {
  /** null until the first save. */
  id: string | null;
  month: string;
  status: TourPlanStatus;
  submittedAt: string | null;
  editable: boolean;
  items: PlanItem[];
  warnings: FrequencyWarning[];
};

export type TourPlanSummary = {
  id: string;
  month: string;
  status: TourPlanStatus;
  itemCount: number;
  submittedAt: string | null;
};

export type PlanningOptions = {
  doctors: {
    id: string;
    name: string;
    specialty: string;
    doctorClass: DoctorClass;
    territoryCode: string;
    /** Weekdays with chamber hours (empty = unknown). */
    days: Weekday[];
  }[];
  pharmacies: { id: string; name: string; address: string; territoryCode: string }[];
  visitsPerMonth: Record<DoctorClass, number>;
  /** Doctors whose class frequency is checked (the owner's own territory); empty for managers. */
  frequencyDoctorIds: string[];
};
