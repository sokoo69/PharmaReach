import { ok, requirePermission } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { isReportKey, reportParamsSchema } from "@/modules/reports/schema";
import { runReport } from "@/modules/reports/service";

export const GET = requirePermission<{ key: string }>(
  PERMS.report.read,
  async (req, { params, user }) => {
    if (!isReportKey(params.key)) throw new AppError("NOT_FOUND", "Unknown report");
    const input = reportParamsSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    return ok(await runReport(user, params.key, input));
  },
);
