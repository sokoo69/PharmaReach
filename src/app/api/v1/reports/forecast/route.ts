import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { forecastQuerySchema } from "@/modules/forecast/schema";
import { salesForecast } from "@/server/ai/forecast-service";

/** Sales forecast per territory in the viewer's scope: this month and the next two. */
export const GET = requirePermission(PERMS.report.read, async (req, { user }) => {
  const query = forecastQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await salesForecast(user, query));
});
