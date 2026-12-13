import { z } from "zod";
import { MAX_PAGE } from "@/lib/pagination";
import type { Signal } from "./rules";

export const RISK_STATUSES = ["PENDING", "GENUINE", "FAKE"] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];
export const RISK_LEVELS = ["HIGH", "MEDIUM"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

const points = z.number();
/** Reader for VisitRisk.signals. */
export const signalsSchema: z.ZodType<Signal[]> = z
  .array(
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("DISTANCE"), points, distanceM: z.number(), radiusM: z.number() }),
      z.object({
        kind: z.literal("SPEED"),
        points,
        km: z.number(),
        minutes: z.number(),
        kmh: z.number(),
        fromDcrId: z.string(),
      }),
      z.object({
        kind: z.literal("MOCK_LOCATION"),
        points,
        why: z.enum(["zero_accuracy", "repeated", "same_in_out"]),
      }),
      z.object({
        kind: z.literal("PHOTO_TIME"),
        points,
        why: z.enum(["before", "after"]),
        minutes: z.number(),
      }),
      z.object({
        kind: z.literal("DEVICE"),
        points,
        why: z.enum(["unknown", "missing", "shared"]),
      }),
    ]),
  )
  .catch([]);

const day = z.iso.date();
export const riskListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(RISK_STATUSES).optional(),
  level: z.enum(RISK_LEVELS).optional(),
  userId: z.string().max(40).optional(),
  from: day.optional(),
  to: day.optional(),
  /** The flag of one visit (visit page). */
  dcrId: z.string().max(40).optional(),
});
export type RiskListQuery = z.output<typeof riskListQuerySchema>;

export const MIN_NOTE = 3;
/** Calling a visit fake needs a reason: the MPO reads it. */
export const riskReviewSchema = z
  .object({
    outcome: z.enum(["GENUINE", "FAKE"]),
    note: z.string().trim().max(500).default(""),
  })
  .refine((v) => v.outcome !== "FAKE" || v.note.length >= MIN_NOTE, {
    message: "note_required",
    path: ["note"],
  });
export type RiskReviewInput = z.input<typeof riskReviewSchema>;

export type VisitRiskDto = {
  id: string;
  score: number;
  level: RiskLevel;
  status: RiskStatus;
  /** Strongest first. */
  signals: Signal[];
  visit: {
    id: string;
    checkInAt: string;
    valid: boolean;
    hasPhoto: boolean;
    mpo: { id: string; name: string };
    target: { kind: "DOCTOR" | "PHARMACY"; name: string; territoryCode: string };
  };
  reviewed: { at: string; by: string; note: string | null } | null;
};
