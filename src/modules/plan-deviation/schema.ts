import type { DoctorClass } from "@/modules/doctors/schema";
import type { TourPlanStatus } from "@/modules/tour-plans/schema";

export type ItemStatus = "VISITED" | "VISITED_OTHER_DAY" | "INVALID" | "MISSED" | "PENDING";

export type PlannedCall = {
  id: string;
  date: string;
  doctorId: string | null;
  pharmacyId: string | null;
  status: ItemStatus;
  /** The DCR that decided the status (null when none). */
  visitId: string | null;
  visitDate: string | null;
};

export type ActualCall = {
  /** Dcr id. */
  id: string;
  checkInAt: string;
  doctorId: string | null;
  pharmacyId: string | null;
  valid: boolean;
  /** No plan item (or one outside this month's plan). */
  unplanned: boolean;
  /** Linked to an item planned for another day. */
  plannedFor: string | null;
};

export type DayCounts = {
  planned: number;
  visited: number;
  missed: number;
  pending: number;
  invalid: number;
  otherDay: number;
  unplanned: number;
};

export type DayDeviation = {
  date: string;
  planned: PlannedCall[];
  actual: ActualCall[];
  counts: DayCounts;
};

export type DeviationTotals = DayCounts & {
  /** Visited on the planned day ÷ planned, for days already over; null when nothing is due yet. */
  adherencePct: number | null;
};

export type DeviationReport = {
  mpo: { id: string; name: string };
  month: string;
  plan: { id: string; status: TourPlanStatus } | null;
  days: DayDeviation[];
  totals: DeviationTotals;
  /** Names for every doctor / pharmacy referenced above. */
  doctors: Record<string, { name: string; doctorClass: DoctorClass; specialty: string }>;
  pharmacies: Record<string, { name: string; address: string }>;
};

export type FieldPerson = { id: string; name: string; territoryCode: string };
