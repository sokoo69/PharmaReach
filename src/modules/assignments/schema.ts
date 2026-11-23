import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import type { OrgNodeType } from "@/modules/org/schema";

export const ASSIGNMENT_KINDS = ["TERRITORY", "MANAGER"] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];

/** Node types each kind may point at. */
export const ASSIGNABLE_TYPES: Record<AssignmentKind, readonly OrgNodeType[]> = {
  TERRITORY: ["TERRITORY"],
  MANAGER: ["ZONE", "REGION", "AREA"],
};

const day = z.string().refine(isIsoDay, { message: "invalid_date" });
const kind = z.enum(ASSIGNMENT_KINDS);

/** Assign, or transfer when an open assignment exists (it is closed on startDate). */
export const assignSchema = z.object({ kind, nodeId: z.string().min(1).max(40), startDate: day });
export type AssignInput = z.input<typeof assignSchema>;

/** Close the open assignment: the person no longer holds it from endDate on. */
export const endAssignmentSchema = z.object({ kind, endDate: day });
export type EndAssignmentInput = z.input<typeof endAssignmentSchema>;

export type AssignmentDto = {
  id: string;
  kind: AssignmentKind;
  node: { id: string; type: OrgNodeType; code: string; name: string; deleted: boolean };
  /** Dhaka day, inclusive. */
  startDate: string;
  /** Dhaka day, exclusive; null = open-ended. */
  endDate: string | null;
};

/** Newest first. */
export type AssignmentHistory = Record<AssignmentKind, AssignmentDto[]>;
