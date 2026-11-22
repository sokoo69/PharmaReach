import { db, unscopedDb } from "@/lib/db";
import { dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { skipTake } from "@/lib/pagination";
import type { AuditEntryDto, AuditFacets, AuditQuery } from "./schema";

const asObject = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Tenant audit log, newest first. Scoped client: only the current tenant's rows. */
export async function listAuditLogs(
  query: AuditQuery,
): Promise<{ items: AuditEntryDto[]; total: number }> {
  const where = {
    ...(query.actorId && { actorId: query.actorId }),
    ...(query.entity && { entity: query.entity }),
    ...((query.from || query.to) && {
      createdAt: {
        ...(query.from && { gte: dhakaDayStart(query.from) }),
        ...(query.to && { lt: dhakaDayEnd(query.to) }),
      },
    }),
    ...(query.q && {
      OR: [{ action: { contains: query.q, mode: "insensitive" as const } }, { entityId: query.q }],
    }),
  };
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      ...skipTake(query),
      select: {
        id: true,
        createdAt: true,
        action: true,
        entity: true,
        entityId: true,
        before: true,
        after: true,
        ip: true,
        actor: { select: { id: true, name: true, email: true } },
      },
    }),
    db.auditLog.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      before: asObject(r.before),
      after: asObject(r.after),
    })),
    total,
  };
}

/** Filter options: the people and entity types that appear in this tenant's log. */
export async function getAuditFacets(): Promise<AuditFacets> {
  const [byActor, byEntity] = await Promise.all([
    db.auditLog.groupBy({ by: ["actorId"], where: { actorId: { not: null } } }),
    db.auditLog.groupBy({ by: ["entity"] }),
  ]);
  const ids = byActor.map((r) => r.actorId).filter((id): id is string => Boolean(id));
  // Actor ids come from this tenant's own log; platform super admins (no tenant) can be among
  // them, so names are read unscoped by exactly those ids.
  const actors = await unscopedDb.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return { actors, entities: byEntity.map((r) => r.entity).sort() };
}
