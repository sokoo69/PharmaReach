import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { listQuerySchema } from "@/lib/pagination";

export const LEAVE_TYPES = ["CASUAL", "SICK", "ANNUAL", "UNPAID", "OTHER"] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];
export const LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

const day = z.string().refine(isIsoDay, { message: "invalid_date" });

export const leaveInputSchema = z.object({
  type: z.enum(LEAVE_TYPES),
  startDate: day,
  endDate: day,
  reason: z.string().trim().min(3).max(300),
});
export type LeaveInput = z.input<typeof leaveInputSchema>;
export type LeaveData = z.output<typeof leaveInputSchema>;

export const leaveDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z
    .string()
    .trim()
    .max(300)
    .nullish()
    .transform((v) => v || null),
});

export const leaveListQuerySchema = listQuerySchema.extend({
  status: z.enum(LEAVE_STATUSES).optional(),
  /** Only the viewer's own requests. */
  mine: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});
export type LeaveListQuery = z.output<typeof leaveListQuerySchema>;

export type LeaveDto = {
  id: string;
  user: { id: string; name: string };
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
};
