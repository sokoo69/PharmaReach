import { randomUUID } from "node:crypto";
import type { Session } from "next-auth";
import { unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { modelDelegate, seedDemo, TENANT_MODELS, wipeTenantData } from "@/server/demo";
import { monthOf, type DemoContext } from "@/server/demo/context";

const u = unscopedDb;
type Actor = Partial<Session["user"]>;
export type Company = {
  tenantId: string;
  ctx: DemoContext;
  ids: Ids;
  as: (role: SystemRoleKey) => Actor;
};
/** One record of each kind, in the state its action needs. */
export type Ids = Awaited<ReturnType<typeof pickIds>>;

/** A demo company on the full plan, plus rows for the models the demo leaves empty. */
export async function createCompany(name: string): Promise<Company> {
  const slug = `sec-${name}-${Date.now()}`;
  const { id: tenantId } = await u.tenant.create({ data: { name, slug } });
  const ctx = await seedDemo(tenantId, {
    months: 2,
    password: null,
    emailDomain: `${slug}.test`,
  });
  const extras = await seedExtras(ctx);
  const ids = await pickIds(ctx, extras);
  const as = (role: SystemRoleKey): Actor => {
    const user = ctx.users.find((x) => x.role === role)!;
    return {
      id: user.id,
      name: user.name,
      tenantId,
      roleIds: [],
      permissions: [...(role === "SUPER_ADMIN" ? PERMISSIONS : SYSTEM_ROLES[role].permissions)],
      isSuperAdmin: false,
      deviceKey: `${tenantId}-${role}`,
      impersonation: null,
    };
  };
  return { tenantId, ctx, ids, as };
}

async function seedExtras(ctx: DemoContext) {
  const T = { tenantId: ctx.tenantId };
  const admin = ctx.users.find((x) => x.role === "SUPER_ADMIN")!.id;
  const mpo = ctx.users.find((x) => x.role === "MPO")!.id;
  const planId = (await u.plan.findUniqueOrThrow({ where: { code: "ENTERPRISE" } })).id;
  const id = { select: { id: true } } as const;
  await u.subscription.create({
    data: { ...T, planId, status: "ACTIVE", startDate: new Date(Date.now() - 86_400_000) },
  });
  const invoice = await u.invoice.create({
    data: {
      ...T,
      number: `SEC-${randomUUID()}`,
      planId,
      planName: "Enterprise",
      amount: "100.00",
      createdById: admin,
    },
    ...id,
  });
  const payment = await u.billingPayment.create({
    data: {
      ...T,
      invoiceId: invoice.id,
      provider: "BKASH",
      reference: `sec-${randomUUID()}`,
      amount: "100.00",
    },
    select: { reference: true },
  });
  await u.impersonationSession.create({
    data: { ...T, adminId: admin, reason: "security test", expiresAt: new Date() },
  });
  for (const [userId, role] of [
    [admin, "SUPER_ADMIN"],
    [mpo, "MPO"],
  ])
    await u.device.create({
      data: { ...T, userId, deviceKey: `${ctx.tenantId}-${role}`, status: "ACTIVE" },
    });
  const device = await u.device.create({
    data: { ...T, userId: mpo, deviceKey: `${ctx.tenantId}-new`, status: "PENDING" },
    ...id,
  });
  const importJob = await u.importJob.create({
    data: {
      ...T,
      type: "DOCTOR",
      fileName: "doctors.csv",
      createdById: admin,
      totalRows: 1,
      validRows: 0,
      rows: [{ row: 2, values: { name: "x" }, errors: [{ column: "name", code: "required" }] }],
    },
    ...id,
  });
  const exportJob = await u.exportJob.create({
    data: { ...T, createdById: admin, key: "doctors", format: "CSV", params: {}, locale: "en" },
    ...id,
  });
  await u.syncOp.create({
    data: { ...T, userId: mpo, opId: randomUUID(), type: "dcr.check_in", status: "APPLIED" },
  });
  const notification = await u.notification.findFirstOrThrow({ where: T, ...id });
  await u.notificationDelivery.create({
    data: { ...T, notificationId: notification.id, channel: "EMAIL", status: "SENT" },
  });
  const customRole = await u.role.create({ data: { ...T, name: "Custom role" }, ...id });
  const proposal = await u.incentiveRuleProposal.create({
    data: { ...T, basis: "PRIMARY", thresholdPct: "90", ratePct: "1", proposedById: mpo },
    ...id,
  });
  return { payment, device, importJob, exportJob, notification, customRole, proposal };
}

type Extras = Awaited<ReturnType<typeof seedExtras>>;

async function pickIds(ctx: DemoContext, x: Extras) {
  const where = { tenantId: ctx.tenantId };
  const first = async <T extends { id: string }>(row: Promise<T>) => (await row).id;
  const order = (status: "PENDING" | "CONFIRMED" | "DISPATCHED" | "DELIVERED") =>
    first(u.order.findFirstOrThrow({ where: { ...where, status } }));
  const t = ctx.territories[0];
  const mpo = t.mpoId;
  return {
    month: monthOf(ctx, 0),
    today: ctx.today,
    territory: t.id,
    area: ctx.nodeId["DHK-S"],
    mpo,
    /** Someone else to edit or assign. */
    person: ctx.territories[1].mpoId,
    portalUser: ctx.users.find((p) => p.role === "DISTRIBUTOR")!.id,
    role: await first(u.role.findFirstOrThrow({ where: { ...where, key: "PRODUCT_MANAGER" } })),
    customRole: x.customRole.id,
    device: x.device.id,
    doctor: t.doctors[0].id,
    chamber: t.doctors[0].chamber,
    pharmacy: t.pharmacies[0].id,
    product: ctx.products[0].id,
    batch: ctx.batches[0].id,
    depot: ctx.depots[0].id,
    depotAssignment: await first(u.depotAssignment.findFirstOrThrow({ where })),
    distributor: ctx.depots[0].distributorId,
    distributorUser: await first(u.distributorUser.findFirstOrThrow({ where })),
    stockItem: await first(
      u.stockItem.findFirstOrThrow({ where: { ...where, depotId: ctx.depots[0].id } }),
    ),
    pendingOrder: await order("PENDING"),
    confirmedOrder: await order("CONFIRMED"),
    dispatchedOrder: await order("DISPATCHED"),
    deliveredOrder: await first(
      u.order.findFirstOrThrow({
        where: { ...where, status: "DELIVERED", pharmacyId: t.pharmacies[0].id },
      }),
    ),
    returnClaim: await first(
      u.returnClaim.findFirstOrThrow({ where: { ...where, status: "PENDING" } }),
    ),
    visit: await first(
      u.dcr.findFirstOrThrow({ where: { ...where, mpoId: mpo }, orderBy: { checkInAt: "asc" } }),
    ),
    planItem: await first(
      u.tourPlanItem.findFirstOrThrow({ where: { ...where, plan: { ownerId: mpo } } }),
    ),
    tourPlan: await first(
      u.tourPlan.findFirstOrThrow({ where: { ...where, status: "SUBMITTED" } }),
    ),
    visitRisk: await first(u.visitRisk.findFirstOrThrow({ where })),
    leave: await first(u.leaveRequest.findFirstOrThrow({ where: { ...where, status: "PENDING" } })),
    expense: await first(u.expense.findFirstOrThrow({ where: { ...where, status: "SUBMITTED" } })),
    sampleCount: await first(u.sampleCount.findFirstOrThrow({ where })),
    sampleAlert: await first(u.sampleAlert.findFirstOrThrow({ where })),
    target: await first(u.target.findFirstOrThrow({ where })),
    proposal: x.proposal.id,
    dispute: await first(u.incentiveDispute.findFirstOrThrow({ where })),
    importJob: x.importJob.id,
    exportJob: x.exportJob.id,
    paymentRef: x.payment.reference,
    notification: x.notification.id,
  };
}

type Readable = { findMany: (a: object) => Promise<Record<string, unknown>[]> };

/** Every row of a company, per model, in a fixed order. */
export async function dump(tenantId: string): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const model of TENANT_MODELS) {
    const rows = await (modelDelegate(u, model) as Readable).findMany({
      where: { tenantId },
      orderBy: { id: "asc" },
    });
    out[model] = rows.map((r) =>
      JSON.stringify(r, (_k, v: unknown) => (typeof v === "bigint" ? String(v) : v)),
    );
  }
  return out;
}

/** Record ids (cuid or uuid) found in any text. */
export const idsIn = (text: string): string[] =>
  text.match(/\bc[a-z0-9]{24}\b|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g) ?? [];

export const inCompany = <T>(c: Company, fn: () => Promise<T>) => runWithTenant(c.tenantId, fn);

export async function removeCompany(tenantId: string): Promise<void> {
  await wipeTenantData(tenantId);
  await u.tenant.delete({ where: { id: tenantId } });
}
