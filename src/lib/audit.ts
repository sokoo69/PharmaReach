import type { Prisma } from "../generated/prisma/client";
// Audit rows can have tenantId = null (platform actions), so they are written unscoped;
// tenantId always comes from the actor's session or the tenant being acted on, never the request.
import { unscopedDb } from "./db";

/** Who acted. tenantId is null for platform super admins. */
export type AuditActor = { id: string; tenantId: string | null };
export type RequestMeta = { ip: string; userAgent: string | null };

type Snapshot = Record<string, unknown>;

export type AuditInput = {
  entity: string;
  entityId: string;
  /** Dotted verb, e.g. "role.update". */
  action: string;
  before?: Snapshot | null;
  after?: Snapshot | null;
  /** Defaults to the actor's tenant. Super admins acting on a tenant pass that tenant. */
  tenantId?: string | null;
};

/** Never written to the audit log. */
const REDACTED_KEYS = new Set([
  "password",
  "passwordHash",
  "twoFactorSecret",
  "twoFactorBackupCodes",
  "token",
]);

function toJson(value: unknown): Prisma.InputJsonValue | null {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "toFixed" in value) return String(value); // Decimal
  if (Array.isArray(value)) return value.map((v) => toJson(v)) as Prisma.InputJsonValue;
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, REDACTED_KEYS.has(k) ? "[redacted]" : toJson(v)]),
    ) as Prisma.InputJsonValue;
  }
  return value as Prisma.InputJsonValue;
}

const same = (a: unknown, b: unknown) => JSON.stringify(toJson(a)) === JSON.stringify(toJson(b));

/**
 * For updates, keep only the keys whose value changed (both sides), so the log shows the diff.
 * For creates (no before) or deletes (no after) the full snapshot is kept.
 */
export function diffSnapshots(before?: Snapshot | null, after?: Snapshot | null) {
  if (!before || !after) return { before: before ?? null, after: after ?? null };
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (k) => !same(before[k], after[k]),
  );
  return {
    before: Object.fromEntries(keys.map((k) => [k, before[k]])),
    after: Object.fromEntries(keys.map((k) => [k, after[k]])),
  };
}

/** Write one audit row: who (actor), when (createdAt), what (entity, action), before/after diff. */
export async function audit(
  actor: AuditActor,
  meta: RequestMeta,
  input: AuditInput,
): Promise<void> {
  const { before, after } = diffSnapshots(input.before, input.after);
  await unscopedDb.auditLog.create({
    data: {
      tenantId: input.tenantId === undefined ? actor.tenantId : input.tenantId,
      actorId: actor.id,
      entity: input.entity,
      entityId: input.entityId,
      action: input.action,
      before: toJson(before) ?? undefined,
      after: toJson(after) ?? undefined,
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
    },
  });
}

/** Many audit rows in one insert (bulk operations such as CSV import), same rules as audit(). */
export async function auditMany(
  actor: AuditActor,
  meta: RequestMeta,
  inputs: readonly AuditInput[],
): Promise<void> {
  if (!inputs.length) return;
  await unscopedDb.auditLog.createMany({
    data: inputs.map((input) => {
      const { before, after } = diffSnapshots(input.before, input.after);
      return {
        tenantId: input.tenantId === undefined ? actor.tenantId : input.tenantId,
        actorId: actor.id,
        entity: input.entity,
        entityId: input.entityId,
        action: input.action,
        before: toJson(before) ?? undefined,
        after: toJson(after) ?? undefined,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
      };
    }),
  });
}
