import { z } from "zod";
import { ok, requirePermission } from "@/lib/api";
import { isIsoDay } from "@/lib/dates";
import { PERMS } from "@/lib/permissions";
import { getDailyReport } from "@/modules/dcr/query";

const querySchema = z.object({
  userId: z.string().min(1).max(40),
  date: z.string().refine(isIsoDay, { message: "invalid_date" }),
});

/** One person's compiled day: every call with products, feedback, notes and timings. */
export const GET = requirePermission(PERMS.dcr.read, async (req, { user }) => {
  const { userId, date } = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await getDailyReport(user, userId, date));
});
