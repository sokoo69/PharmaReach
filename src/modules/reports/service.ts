import type { SessionUser } from "@/lib/api";
import { reportContext } from "./context";
import { REPORTS } from "./defs";
import type { ReportKey, ReportParams, ReportResult } from "./schema";

/** Runs one report for the viewer (report:read), limited to their territory scope. */
export async function runReport(
  viewer: SessionUser,
  key: ReportKey,
  params: ReportParams,
): Promise<ReportResult> {
  const def = REPORTS[key];
  const ctx = await reportContext(viewer, params);
  const { rows, totals } = await def.run(ctx);
  return {
    key,
    params,
    columns: def.columns,
    rows,
    totals,
    generatedAt: new Date().toISOString(),
  };
}
