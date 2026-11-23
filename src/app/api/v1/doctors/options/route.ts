import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getDoctorOptions } from "@/modules/doctors/service";

/** Territories and specialties within the user's scope, for filters and the doctor form. */
export const GET = requirePermission(PERMS.doctor.read, async (_req, { user }) =>
  ok(await getDoctorOptions(user)),
);
