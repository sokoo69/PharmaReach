import { z } from "zod";
import { isIsoDay } from "@/lib/dates";

export const REPORT_KEYS = [
  "doctor-coverage",
  "call-average",
  "product-sales",
  "territory-comparison",
  "sample-utilization",
  "expense-sales",
] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];
export const isReportKey = (v: string): v is ReportKey =>
  (REPORT_KEYS as readonly string[]).includes(v);

/** Longest range one report may cover (days, inclusive). */
export const MAX_RANGE_DAYS = 366;

const day = z.string().refine(isIsoDay, { message: "invalid_date" });

export const reportParamsSchema = z
  .object({
    from: day,
    to: day,
    /** Org unit to narrow to (must be within the viewer's reach). */
    node: z.string().min(1).max(40).optional(),
  })
  .refine((p) => p.from <= p.to, { message: "from_after_to", path: ["to"] })
  .refine(
    (p) =>
      (Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 86_400_000 + 1 <=
      MAX_RANGE_DAYS,
    { message: "range_too_long", path: ["to"] },
  );
export type ReportParams = z.output<typeof reportParamsSchema>;

/** Column labels live under reports.columns.<key> (bn + en). */
export const COLUMN_KEYS = [
  "mpo",
  "territory",
  "area",
  "product",
  "doctors",
  "visited",
  "coveragePct",
  "aDoctors",
  "aVisited",
  "aCoveragePct",
  "calls",
  "fieldDays",
  "avgCalls",
  "doctorCalls",
  "pharmacyCalls",
  "validCalls",
  "validPct",
  "secondaryQty",
  "secondaryValue",
  "primaryQty",
  "primaryValue",
  "totalValue",
  "sharePct",
  "target",
  "achievementPct",
  "orders",
  "planned",
  "received",
  "issued",
  "returned",
  "doctorsGiven",
  "utilizationPct",
  "expense",
  "pendingExpense",
  "sales",
  "ratioPct",
] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];

/** text: as is; int / decimal: numbers; money: "taka.paisa" string; pct: number (%). */
export type ColumnType = "text" | "int" | "decimal" | "money" | "pct";
export type ReportColumn = { key: ColumnKey; type: ColumnType };

export type Cell = string | number | null;
export type ReportRow = { id: string } & Partial<Record<ColumnKey, Cell>>;

export type ReportResult = {
  key: ReportKey;
  params: ReportParams;
  columns: ReportColumn[];
  rows: ReportRow[];
  /** Same columns; text columns empty. */
  totals: ReportRow | null;
  generatedAt: string;
};
