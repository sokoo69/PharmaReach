import { z } from "zod";
import type { OrgNodeType } from "@/modules/org/schema";

export const nodeQuerySchema = z.object({ node: z.string().min(1).max(40).optional() });

/** One person's (or a group's) field day. */
export type DayCounts = {
  planned: number;
  plannedDone: number;
  calls: number;
  valid: number;
};

export type Kpis = DayCounts & {
  people: number;
  /** Checked in at least once today. */
  active: number;
  onLeave: number;
  notStarted: number;
  unplanned: number;
  /** plannedDone / planned, %, 1 decimal; null without a plan. */
  planPct: number | null;
  /** valid / calls, %. */
  validPct: number | null;
  /** calls / active people. */
  avgCalls: number | null;
  ordersToday: number;
  orderValueToday: string;
};

export type PersonStatus = "IN_VISIT" | "ACTIVE" | "NOT_STARTED" | "ON_LEAVE";

export type PersonRow = DayCounts & {
  id: string;
  name: string;
  territory: { id: string; code: string; name: string };
  status: PersonStatus;
  unplanned: number;
  firstCheckInAt: string | null;
  lastCheckInAt: string | null;
  orders: number;
  orderValue: string;
};

export type CheckInPoint = {
  dcrId: string;
  mpo: { id: string; name: string };
  lat: number;
  lng: number;
  at: string;
  checkOutAt: string | null;
  place: string;
  kind: "DOCTOR" | "PHARMACY";
  valid: boolean;
  planned: boolean;
};

export type NodeRef = { id: string; type: OrgNodeType; code: string; name: string };

export type LiveTeam = {
  day: string;
  generatedAt: string;
  /** The unit narrowed to (drill-down), else the viewer's whole scope. */
  node: NodeRef | null;
  kpis: Kpis;
  people: PersonRow[];
  points: CheckInPoint[];
};

export type DrillRow = NodeRef & {
  kpis: Kpis;
  mtdCalls: number;
  mtdOrderValue: string;
  /** Whether the row can be opened one level further (not for territories). */
  canDrill: boolean;
};

export type Drilldown = {
  day: string;
  node: NodeRef | null;
  /** Breadcrumb from the viewer's top unit down to `node`. */
  path: NodeRef[];
  rows: DrillRow[];
  totals: DrillRow["kpis"] & { mtdCalls: number; mtdOrderValue: string };
};
