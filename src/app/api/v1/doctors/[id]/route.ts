import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { deleteDoctor, getDoctor, updateDoctor } from "@/modules/doctors/service";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.doctor.read, async (_req, { params, user }) =>
  ok(await getDoctor(user, params.id)),
);

export const PATCH = requirePermission<Params>(
  PERMS.doctor.update,
  async (req, { params, user, meta }) => {
    const input = doctorInputSchema.parse(await readJson(req));
    return ok(await updateDoctor(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.doctor.delete,
  async (_req, { params, user, meta }) => {
    await deleteDoctor(user, params.id, meta);
    return ok(null);
  },
);
