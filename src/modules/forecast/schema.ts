import { z } from "zod";

export const BASES = ["SECONDARY", "PRIMARY"] as const;
export type Basis = (typeof BASES)[number];

export const forecastQuerySchema = z.object({
  /** SECONDARY = delivered pharmacy orders, PRIMARY = imported distributor sales. */
  basis: z.enum(BASES).default("SECONDARY"),
  /** Org unit to narrow to (must be within the viewer's reach). */
  node: z.string().min(1).max(40).optional(),
});
export type ForecastQuery = z.output<typeof forecastQuerySchema>;

/** Amounts are "taka.paisa" strings; forecasts are whole taka. */
export type ForecastRow = {
  id: string;
  code: string;
  name: string;
  area: string | null;
  /** Last complete month. */
  lastMonth: string;
  soFar: string;
  /** This month and the next two; null = too little history. */
  next: [string, string, string] | null;
  seasonal: boolean;
  /** Average miss on recent months, %; null = not enough months to tell. */
  errorPct: number | null;
};

export type ForecastDto = {
  basis: Basis;
  /** "YYYY-MM" of the three forecast months; the first is the current one. */
  months: [string, string, string];
  rows: ForecastRow[];
  total: {
    lastMonth: string;
    soFar: string;
    next: [string, string, string];
    /** Territories left out of `next` because they have too little history. */
    without: number;
  };
  /** Sales of the twelve months before this one, all territories together. */
  history: { month: string; value: string }[];
};
