import { z } from "zod";
import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listAlerts } from "@/modules/samples/alerts";
import { SAMPLE_ALERT_STATUSES } from "@/modules/samples/schema";

const query = z.object({ status: z.enum(SAMPLE_ALERT_STATUSES).default("OPEN") });

/** Sample misuse alerts about MPOs in the viewer's scope. */
export const GET = requirePermission(PERMS.sample.reconcile, async (req, { user }) =>
  ok(await listAlerts(user, query.parse(Object.fromEntries(req.nextUrl.searchParams)))),
);
