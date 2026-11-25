import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { getOfflineBundle } from "@/modules/mpo/offline-service";

/** Doctors (own territory scope), products and today's plan, for the PWA's IndexedDB. */
export const GET = requirePermission(
  [PERMS.doctor.read, PERMS.product.read],
  async (_req, { user }) => ok(await getOfflineBundle(user)),
);
