// Platform (super admin) service: works across tenants, so it uses the unscoped client on purpose.
import { randomBytes } from "node:crypto";
import { audit, type AuditActor, type RequestMeta } from "@/lib/audit";
import { unscopedDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { hashPassword } from "@/lib/password";
import type { z } from "zod";
import { TRIAL_DAYS } from "@/modules/billing/plans";
import { syncSystemRoles } from "./provision";
import type {
  TenantCreated,
  TenantDto,
  TenantStatus,
  tenantCreateSchema,
  tenantListQuerySchema,
} from "./schema";

/** New companies try this plan for TRIAL_DAYS, then fall back to Free. */
const TRIAL_PLAN = "PRO";

const tenantSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  createdAt: true,
  _count: { select: { users: { where: { deletedAt: null } } } },
} as const;

type TenantRow = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  createdAt: Date;
  _count: { users: number };
};

const toDto = (t: TenantRow): TenantDto => ({
  id: t.id,
  name: t.name,
  slug: t.slug,
  status: t.status,
  userCount: t._count.users,
  createdAt: t.createdAt.toISOString(),
});

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "P2002";
}

export async function listTenants(query: z.output<typeof tenantListQuerySchema>) {
  const where = {
    deletedAt: null,
    ...(query.status && { status: query.status }),
    ...(query.q && {
      OR: [
        { name: { contains: query.q, mode: "insensitive" as const } },
        { slug: { contains: query.q.toLowerCase() } },
      ],
    }),
  };
  const [rows, total] = await Promise.all([
    unscopedDb.tenant.findMany({
      where,
      select: tenantSelect,
      orderBy: { createdAt: "desc" },
      ...skipTake(query),
    }),
    unscopedDb.tenant.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

/**
 * New tenant + its system roles + an admin user holding the tenant "Super Admin" role, in one
 * transaction. The admin gets a generated temporary password, returned once.
 */
export async function createTenant(
  actor: AuditActor,
  input: z.output<typeof tenantCreateSchema>,
  meta: RequestMeta,
): Promise<TenantCreated> {
  const [slugTaken, emailTaken] = await Promise.all([
    unscopedDb.tenant.findUnique({ where: { slug: input.slug }, select: { id: true } }),
    unscopedDb.user.findUnique({ where: { email: input.admin.email }, select: { id: true } }),
  ]);
  if (slugTaken) throw new AppError("CONFLICT", "Slug is already in use", { field: "slug" });
  if (emailTaken)
    throw new AppError("CONFLICT", "Email is already in use", { field: "adminEmail" });

  const temporaryPassword = randomBytes(12).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);

  let created: { tenant: TenantRow; adminId: string };
  try {
    created = await unscopedDb.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: input.name, slug: input.slug },
        select: { id: true },
      });
      const roles = await syncSystemRoles(tx, tenant.id);
      const admin = await tx.user.create({
        data: {
          tenantId: tenant.id,
          name: input.admin.name,
          email: input.admin.email,
          passwordHash,
        },
        select: { id: true },
      });
      await tx.userRole.create({
        data: { tenantId: tenant.id, userId: admin.id, roleId: roles.SUPER_ADMIN },
      });
      const trial = await tx.plan.findFirst({
        where: { code: TRIAL_PLAN, isActive: true, deletedAt: null },
        select: { id: true },
      });
      // Without it the company simply starts on the Free plan.
      if (trial) {
        const now = new Date();
        await tx.subscription.create({
          data: {
            tenantId: tenant.id,
            planId: trial.id,
            status: "TRIALING",
            startDate: now,
            periodEnd: new Date(now.getTime() + TRIAL_DAYS * 86_400_000),
          },
        });
      }
      const row = await tx.tenant.findUniqueOrThrow({
        where: { id: tenant.id },
        select: tenantSelect,
      });
      return { tenant: row, adminId: admin.id };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Slug or email is already in use");
    throw err;
  }

  const tenantId = created.tenant.id;
  await audit(actor, meta, {
    tenantId,
    entity: "Tenant",
    entityId: tenantId,
    action: "tenant.create",
    after: { name: input.name, slug: input.slug, status: "ACTIVE" },
  });
  await audit(actor, meta, {
    tenantId,
    entity: "User",
    entityId: created.adminId,
    action: "user.create",
    after: { name: input.admin.name, email: input.admin.email, roles: ["Super Admin"] },
  });

  return {
    tenant: toDto(created.tenant),
    admin: { email: input.admin.email, temporaryPassword },
  };
}

/** Suspended tenants' users cannot sign in; active sessions end at their next claims refresh (≤5 min). */
export async function setTenantStatus(
  actor: AuditActor,
  id: string,
  status: TenantStatus,
  meta: RequestMeta,
): Promise<TenantDto> {
  const before = await unscopedDb.tenant.findFirst({
    where: { id, deletedAt: null },
    select: tenantSelect,
  });
  if (!before) throw new AppError("NOT_FOUND", "Tenant not found");
  if (before.status === status) return toDto(before);

  const after = await unscopedDb.tenant.update({
    where: { id },
    data: { status },
    select: tenantSelect,
  });
  await audit(actor, meta, {
    tenantId: id,
    entity: "Tenant",
    entityId: id,
    action: status === "SUSPENDED" ? "tenant.suspend" : "tenant.activate",
    before: { status: before.status },
    after: { status: after.status },
  });
  return toDto(after);
}
