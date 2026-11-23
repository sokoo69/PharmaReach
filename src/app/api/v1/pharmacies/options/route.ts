import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getPharmacyOptions } from "@/modules/pharmacies/service";

/** Territories within the user's scope, for filters and the pharmacy form. */
export const GET = requirePermission(PERMS.pharmacy.read, async (_req, { user }) =>
  ok(await getPharmacyOptions(user)),
);
