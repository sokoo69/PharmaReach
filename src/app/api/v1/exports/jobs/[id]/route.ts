import { ok, requirePermission } from "@/lib/api";
import { getExportJob } from "@/modules/exports/service";

export const GET = requirePermission<{ id: string }>([], async (_req, { params, user }) =>
  ok(await getExportJob(user, params.id)),
);
