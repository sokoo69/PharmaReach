import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { monthSchema, savePlanSchema } from "@/modules/tour-plans/schema";
import { getMyPlan, saveMyPlan } from "@/modules/tour-plans/service";

type Params = { month: string };

/** My plan for a month (an unsaved empty draft when none exists yet). */
export const GET = requirePermission<Params>(
  PERMS.tourplan.create,
  async (_req, { params, user }) => ok(await getMyPlan(user, monthSchema.parse(params.month))),
);

/** Save the draft: items replace the previous ones. */
export const PUT = requirePermission<Params>(
  PERMS.tourplan.create,
  async (req, { params, user, meta }) => {
    const month = monthSchema.parse(params.month);
    const { items } = savePlanSchema.parse(await readJson(req));
    const normalized = items.map((i) => ({
      date: i.date,
      doctorId: i.doctorId ?? null,
      pharmacyId: i.pharmacyId ?? null,
    }));
    return ok(await saveMyPlan(user, month, normalized, meta));
  },
);
