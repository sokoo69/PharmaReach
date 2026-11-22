import type { Prisma } from "../generated/prisma/client";
import { unscopedDb } from "./db";

export type AuditEntry = {
  /** null only for platform-level actions (super admin). Always from the session, never the request. */
  tenantId: string | null;
  actorId: string | null;
  entity: string;
  entityId: string;
  action: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  ip?: string | null;
  userAgent?: string | null;
};

/**
 * Append an audit log row. Uses the unscoped client because tenantId can be null for platform
 * actions; callers pass tenantId from the session.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  await unscopedDb.auditLog.create({
    data: {
      tenantId: entry.tenantId,
      actorId: entry.actorId,
      entity: entry.entity,
      entityId: entry.entityId,
      action: entry.action,
      before: entry.before,
      after: entry.after,
      ip: entry.ip ?? null,
      userAgent: entry.userAgent?.slice(0, 500) ?? null,
    },
  });
}
