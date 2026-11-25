import { z } from "zod";
import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getDeviation } from "@/modules/plan-deviation/service";
import { monthSchema } from "@/modules/tour-plans/schema";

type Params = { userId: string; month: string };

/** Planned vs actual for one person and month (self, managers above them, or national). */
export const GET = requirePermission<Params>(PERMS.tourplan.read, async (_req, { params, user }) =>
  ok(
    await getDeviation(
      user,
      z.string().min(1).max(40).parse(params.userId),
      monthSchema.parse(params.month),
    ),
  ),
);
