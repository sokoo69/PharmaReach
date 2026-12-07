import { z } from "zod";
import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { listStockAlerts } from "@/modules/stock-alerts/service";

const query = z.object({
  depotId: z.string().max(40).optional(),
  kind: z.enum(["LOW_STOCK", "NEAR_EXPIRY", "EXPIRED"]).optional(),
});

/** Open stock alerts for the user's depots. */
export const GET = requirePermission(PERMS.inventory.read, async (req, { user }) =>
  ok(await listStockAlerts(user, query.parse(Object.fromEntries(req.nextUrl.searchParams)))),
);
