// Platform (super admin) service: works across tenants, so it uses the unscoped client on purpose.
import { audit, type RequestMeta } from "@/lib/audit";
import { unscopedDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { IMPERSONATION_MINUTES, type Impersonation } from "./claims";

/** Only someone who is a platform super admin right now (the session may be older). */
async function assertSuperAdmin(adminId: string): Promise<void> {
  const ok = await unscopedDb.user.count({
    where: { id: adminId, isSuperAdmin: true, status: "ACTIVE", deletedAt: null },
  });
  if (!ok) throw new AppError("FORBIDDEN", "Platform admins only");
}

/** Records who looks at which company and why, before anything is shown. */
export async function startImpersonation(
  adminId: string,
  data: { tenantId: string; reason: string },
  meta: RequestMeta,
): Promise<string> {
  await assertSuperAdmin(adminId);
  const tenant = await unscopedDb.tenant.findFirst({
    where: { id: data.tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!tenant) throw new AppError("NOT_FOUND", "Tenant not found");
  const expiresAt = new Date(Date.now() + IMPERSONATION_MINUTES * 60_000);
  const row = await unscopedDb.impersonationSession.create({
    data: { tenantId: tenant.id, adminId, reason: data.reason, expiresAt },
    select: { id: true },
  });
  await audit({ id: adminId, tenantId: null }, meta, {
    tenantId: tenant.id,
    entity: "ImpersonationSession",
    entityId: row.id,
    action: "support.view_start",
    after: { reason: data.reason, expiresAt },
  });
  return row.id;
}

/** The admin's own session, if it is still open. Read whenever claims are (re)built. */
export async function activeImpersonation(
  id: string,
  adminId: string,
): Promise<Impersonation | null> {
  const row = await unscopedDb.impersonationSession.findFirst({
    where: { id, adminId, endedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, tenantId: true, expiresAt: true, tenant: { select: { name: true } } },
  });
  return (
    row && {
      id: row.id,
      tenantId: row.tenantId,
      tenantName: row.tenant.name,
      expiresAt: row.expiresAt.getTime(),
    }
  );
}

export async function endImpersonation(
  id: string,
  adminId: string,
  meta: RequestMeta,
): Promise<void> {
  const row = await unscopedDb.impersonationSession.findFirst({
    where: { id, adminId, endedAt: null },
    select: { tenantId: true },
  });
  if (!row) return;
  await unscopedDb.impersonationSession.update({ where: { id }, data: { endedAt: new Date() } });
  await audit({ id: adminId, tenantId: null }, meta, {
    tenantId: row.tenantId,
    entity: "ImpersonationSession",
    entityId: id,
    action: "support.view_end",
  });
}
