import { ok, readJson, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { pharmacyInputSchema } from "@/modules/pharmacies/schema";
import { deletePharmacy, getPharmacy, updatePharmacy } from "@/modules/pharmacies/service";

type Params = { id: string };

export const GET = requirePermission<Params>(PERMS.pharmacy.read, async (_req, { params, user }) =>
  ok(await getPharmacy(user, params.id)),
);

/** Credit limit / status changes additionally need pharmacy:credit (checked in the service). */
export const PATCH = requirePermission<Params>(
  PERMS.pharmacy.update,
  async (req, { params, user, meta }) => {
    const input = pharmacyInputSchema.parse(await readJson(req));
    return ok(await updatePharmacy(user, params.id, input, meta));
  },
);

export const DELETE = requirePermission<Params>(
  PERMS.pharmacy.delete,
  async (_req, { params, user, meta }) => {
    await deletePharmacy(user, params.id, meta);
    return ok(null);
  },
);
