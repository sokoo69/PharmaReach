import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
// Tenant is a global model (no tenantId column), so the scoped client does not filter it;
// every query here pins id to the tenant from the request context instead.
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTenantId } from "@/lib/tenant-context";
import { parseStoredSettings, type CompanySettings } from "./schema";

/** Settings of the current tenant (from the request context), defaults filled in. */
export async function getCompanySettings(): Promise<CompanySettings> {
  const tenant = await db.tenant.findUnique({
    where: { id: getTenantId() },
    select: { settings: true },
  });
  if (!tenant) throw new AppError("NOT_FOUND", "Company not found");
  return parseStoredSettings(tenant.settings);
}

export async function updateCompanySettings(
  actor: SessionUser,
  data: CompanySettings,
  meta: RequestMeta,
): Promise<CompanySettings> {
  const tenantId = getTenantId();
  const before = await getCompanySettings();
  await db.tenant.update({ where: { id: tenantId }, data: { settings: data } });
  await audit(actor, meta, {
    entity: "Tenant",
    entityId: tenantId,
    action: "settings.update",
    before,
    after: data,
  });
  return data;
}
