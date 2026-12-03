import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getDoctor } from "@/modules/doctors/service";
import { getDoctorSampleHistory } from "@/modules/samples/issue";

/** Samples a doctor received (all MPOs) and this month's total against the company limit. */
export const GET = requirePermission<{ id: string }>(
  [PERMS.doctor.read, PERMS.sample.read],
  async (_req, { params, user }) => {
    await getDoctor(user, params.id); // territory scope: out-of-scope doctors are NOT_FOUND
    return ok(await getDoctorSampleHistory(params.id));
  },
);
