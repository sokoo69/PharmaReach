import type { DoctorClass } from "@/modules/doctors/schema";

export type VisitStatus = "DUE" | "OVERDUE";

export type VisitPlanRow = {
  doctorId: string;
  name: string;
  specialty: string;
  doctorClass: DoctorClass;
  /** Visits expected this month (company settings, by class). */
  required: number;
  /** Valid visits by this MPO this month. */
  done: number;
  /** Dhaka day the next visit is due by (evenly spread over the month). */
  nextDueDate: string;
  status: VisitStatus;
};

export type VisitPlan = {
  /** "YYYY-MM". */
  month: string;
  /** The MPO's territory today; null when not assigned (empty plan). */
  territory: { id: string; code: string; name: string } | null;
  rows: VisitPlanRow[];
  /** Doctors in the territory whose monthly visits are complete. */
  completed: number;
};

export type OccasionDto = {
  doctorId: string;
  name: string;
  territoryCode: string;
  kind: "BIRTHDAY" | "ANNIVERSARY";
  /** Dhaka day of the occasion. */
  date: string;
  /** Age / anniversary number reached on that date; null when the stored year is unusable. */
  years: number | null;
};
