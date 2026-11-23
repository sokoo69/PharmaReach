import { ok, requirePermission } from "@/lib/api";
import { getImport } from "@/modules/imports/service";

/** Own imports only (checked in the service). Polled while the job runs. */
export const GET = requirePermission<{ id: string }>([], async (_req, { params, user }) =>
  ok(await getImport(user, params.id)),
);
