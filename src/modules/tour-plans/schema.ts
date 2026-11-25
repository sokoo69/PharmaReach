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
  /** Set while SUBMITTED and after a decision. */
  approver: { id: string; name: string } | null;
  history: PlanEventDto[];
};

export type PlanEventType = "SUBMITTED" | "WITHDRAWN" | "APPROVED" | "REJECTED";
export type PlanEventDto = {
  type: PlanEventType;
  comment: string | null;
  actor: string;
  createdAt: string;
};

/** Approver's decision. A rejection must explain what to change. */
export const decisionSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    comment: z.string().trim().max(500).optional().default(""),
  })
  .refine((d) => d.decision === "APPROVE" || d.comment.length >= 3, {
    message: "comment_required",
    path: ["comment"],
  });
export type DecisionInput = z.input<typeof decisionSchema>;

/** A plan as the approver sees it: items with names, warnings, history. */
export type ReviewPlanDto = {
  id: string;
  month: string;
  status: TourPlanStatus;
  owner: { id: string; name: string };
  approver: { id: string; name: string } | null;
  submittedAt: string | null;
  /** The viewer is the assigned approver and the plan awaits a decision. */
  canDecide: boolean;
  items: PlanItem[];
  doctors: PlanningOptions["doctors"];
  pharmacies: PlanningOptions["pharmacies"];
  warnings: FrequencyWarning[];
  history: PlanEventDto[];
};

export type ApprovalQueueItem = {
  id: string;
  month: string;
  status: TourPlanStatus;
  owner: string;
  itemCount: number;
  submittedAt: string | null;
  decidedAt: string | null;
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
