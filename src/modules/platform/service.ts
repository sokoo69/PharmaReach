// Platform (super admin) service: works across tenants, so it uses the unscoped client on purpose.
import { audit, type AuditActor, type RequestMeta } from "@/lib/audit";
import { addDays, dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { unscopedDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { decimalToPaisa, paisaToTaka } from "@/lib/money";
import { runWithTenant } from "@/lib/tenant-context";
import { currentPlan, usage } from "@/modules/billing/access";
import {
  parseFeatures,
  SUBSCRIPTION_STATES,
  subscriptionState,
  type SubscriptionState,
} from "@/modules/billing/plans";
import type { z } from "zod";
import type {
  PlanAdminDto,
  planCreateSchema,
  planInputSchema,
  RevenueSummary,
  tenantPlanSchema,
  TenantUsage,
} from "./schema";

const FREE = "FREE";

// ---------- plans ----------

const planSelect = {
  id: true,
  code: true,
  name: true,
  priceMonthly: true,
  maxUsers: true,
  maxMpos: true,
  features: true,
  isActive: true,
  _count: { select: { subscriptions: { where: { endDate: null } } } },
} as const;

type PlanRow = NonNullable<Awaited<ReturnType<typeof readPlan>>>;
const readPlan = (id: string) =>
  unscopedDb.plan.findFirst({ where: { id, deletedAt: null }, select: planSelect });

const toPlan = ({ _count, ...p }: PlanRow): PlanAdminDto => ({
  ...p,
  priceMonthly: p.priceMonthly.toFixed(2),
  features: parseFeatures(p.features),
  companies: _count.subscriptions,
});

export async function listPlans(): Promise<PlanAdminDto[]> {
  const rows = await unscopedDb.plan.findMany({
    where: { deletedAt: null },
    select: planSelect,
    orderBy: { sortOrder: "asc" },
  });
  return rows.map(toPlan);
}

/** Every company falls back to the Free plan, so it stays free and available; the others cost. */
function assertPlanRules(code: string, data: z.output<typeof planInputSchema>): void {
  const free = Number(data.priceMonthly) === 0;
  if (code === FREE && (!free || !data.isActive)) {
    throw new AppError("CONFLICT", "The Free plan stays free and active", { reason: "free_plan" });
  }
  if (code !== FREE && free) {
    throw new AppError("VALIDATION", "Set a price", { reason: "price_needed" });
  }
}

const snapshot = (p: PlanAdminDto) => ({
  name: p.name,
  priceMonthly: p.priceMonthly,
  maxUsers: p.maxUsers,
  maxMpos: p.maxMpos,
  features: p.features.join(", "),
  isActive: p.isActive,
});

export async function createPlan(
  actor: AuditActor,
  { code, ...data }: z.output<typeof planCreateSchema>,
  meta: RequestMeta,
): Promise<PlanAdminDto> {
  assertPlanRules(code, data);
  if (await unscopedDb.plan.count({ where: { code } })) {
    throw new AppError("CONFLICT", "This code is already used", { reason: "code_taken" });
  }
  const last = await unscopedDb.plan.aggregate({ _max: { sortOrder: true } });
  const { id } = await unscopedDb.plan.create({
    data: { code, ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 },
    select: { id: true },
  });
  const after = toPlan((await readPlan(id))!);
  await audit(actor, meta, {
    entity: "Plan",
    entityId: id,
    action: "plan.create",
    after: { code, ...snapshot(after) },
  });
  return after;
}

/** Limits and features apply at once to every company on the plan; a new price to new invoices. */
export async function updatePlan(
  actor: AuditActor,
  id: string,
  data: z.output<typeof planInputSchema>,
  meta: RequestMeta,
): Promise<PlanAdminDto> {
  const row = await readPlan(id);
  if (!row) throw new AppError("NOT_FOUND", "Plan not found");
  const before = toPlan(row);
  assertPlanRules(before.code, data);
  await unscopedDb.plan.update({ where: { id }, data });
  const after = toPlan((await readPlan(id))!);
  await audit(actor, meta, {
    entity: "Plan",
    entityId: id,
    action: "plan.update",
    before: snapshot(before),
    after: snapshot(after),
  });
  return after;
}

// ---------- one company ----------

async function findTenant(id: string) {
  const tenant = await unscopedDb.tenant.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, name: true, slug: true, status: true, createdAt: true },
  });
  if (!tenant) throw new AppError("NOT_FOUND", "Tenant not found");
  return tenant;
}

export async function tenantUsage(id: string): Promise<TenantUsage> {
  const tenant = await findTenant(id);
  const from = dhakaDayStart(addDays(dhakaDate(new Date()), -29));
  const own = { tenantId: id, deletedAt: null };
  const [plan, used, doctors, pharmacies, products, visitors, orders, last, invoices, views] =
    await Promise.all([
      runWithTenant(id, () => currentPlan()),
      runWithTenant(id, () => usage()),
      unscopedDb.doctor.count({ where: own }),
      unscopedDb.pharmacy.count({ where: own }),
      unscopedDb.product.count({ where: own }),
      unscopedDb.dcr.groupBy({
        by: ["mpoId"],
        where: { tenantId: id, checkInAt: { gte: from } },
        _count: { _all: true },
      }),
      unscopedDb.order.count({ where: { tenantId: id, orderedAt: { gte: from } } }),
      // Support views are ours, not the company's activity.
      unscopedDb.auditLog.findFirst({
        where: { tenantId: id, actor: { tenantId: id } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
      unscopedDb.invoice.findMany({
        where: { tenantId: id },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          number: true,
          planName: true,
          amount: true,
          status: true,
          createdAt: true,
        },
      }),
      unscopedDb.impersonationSession.findMany({
        where: { tenantId: id },
        orderBy: { startedAt: "desc" },
        take: 5,
        select: { id: true, reason: true, startedAt: true, admin: { select: { name: true } } },
      }),
    ]);
  return {
    tenant: { ...tenant, createdAt: tenant.createdAt.toISOString() },
    plan: {
      state: plan.state,
      subscribed: plan.subscribed && {
        name: plan.subscribed.name,
        periodEnd: plan.subscribed.periodEnd?.toISOString() ?? null,
      },
      rules: {
        name: plan.rules.name,
        maxUsers: plan.rules.maxUsers,
        maxMpos: plan.rules.maxMpos,
      },
    },
    usage: used,
    data: { doctors, pharmacies, products },
    recent: {
      visits: visitors.reduce((n, v) => n + v._count._all, 0),
      orders,
      activeMpos: visitors.length,
    },
    lastActivityAt: last?.createdAt.toISOString() ?? null,
    invoices: invoices.map((i) => ({
      ...i,
      amount: i.amount.toFixed(2),
      createdAt: i.createdAt.toISOString(),
    })),
    supportViews: views.map((v) => ({
      id: v.id,
      admin: v.admin.name,
      reason: v.reason,
      startedAt: v.startedAt.toISOString(),
    })),
  };
}

/** Sets a plan by hand (paid by bank, an agreement, a longer trial): closes the old one. */
export async function setTenantPlan(
  actor: AuditActor,
  tenantId: string,
  data: z.output<typeof tenantPlanSchema>,
  meta: RequestMeta,
): Promise<TenantUsage> {
  await findTenant(tenantId);
  const now = new Date();
  const periodEnd = data.until ? dhakaDayEnd(data.until) : null;
  if (periodEnd && periodEnd <= now) {
    throw new AppError("VALIDATION", "The end date has passed", { reason: "past_day" });
  }
  const plan = await unscopedDb.plan.findFirst({
    where: { id: data.planId, deletedAt: null, isActive: true },
    select: { id: true, name: true },
  });
  if (!plan) throw new AppError("NOT_FOUND", "Plan not found");
  const before = await unscopedDb.$transaction(async (tx) => {
    // The same lock as paying and adding people (src/modules/billing).
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId} FOR NO KEY UPDATE`;
    const old = await tx.subscription.findFirst({
      where: { tenantId, endDate: null },
      select: { id: true, periodEnd: true, plan: { select: { name: true } } },
    });
    if (old) await tx.subscription.update({ where: { id: old.id }, data: { endDate: now } });
    await tx.subscription.create({
      data: { tenantId, planId: plan.id, status: "ACTIVE", startDate: now, periodEnd },
    });
    return old;
  });
  await audit(actor, meta, {
    tenantId,
    entity: "Subscription",
    entityId: tenantId,
    action: "billing.plan_set",
    before: { plan: before?.plan.name ?? null, until: before?.periodEnd ?? null },
    after: { plan: plan.name, until: periodEnd, note: data.note },
  });
  return tenantUsage(tenantId);
}

// ---------- revenue ----------

const MONTHS = 12;

export async function revenueSummary(): Promise<RevenueSummary> {
  const now = new Date();
  const thisMonth = dhakaDate(now).slice(0, 7);
  const months: string[] = [];
  for (let m = thisMonth; months.length < MONTHS; m = addDays(`${m}-01`, -1).slice(0, 7))
    months.push(m);
  const from = dhakaDayStart(`${months.at(-1)}-01`);
  const [paid, subs, refunds] = await Promise.all([
    // Dhaka months; Bangladesh has no DST.
    unscopedDb.$queryRaw<{ month: string; total: { toFixed(n: number): string }; n: bigint }[]>`
      SELECT to_char("paidAt" + interval '6 hours', 'YYYY-MM') AS month,
             SUM(amount) AS total, COUNT(*) AS n
        FROM "Invoice"
       WHERE status = 'PAID' AND "paidAt" >= ${from}
       GROUP BY 1`,
    unscopedDb.subscription.findMany({
      where: { endDate: null, tenant: { deletedAt: null, status: "ACTIVE" } },
      select: {
        status: true,
        periodEnd: true,
        plan: { select: { id: true, name: true, priceMonthly: true, sortOrder: true } },
      },
    }),
    unscopedDb.billingPayment.findMany({
      where: { status: "REFUND_DUE" },
      orderBy: { settledAt: "asc" },
      select: {
        id: true,
        amount: true,
        provider: true,
        reference: true,
        createdAt: true,
        tenant: { select: { name: true } },
        invoice: { select: { number: true } },
      },
    }),
  ]);
  const companies = await unscopedDb.tenant.count({
    where: { deletedAt: null, status: "ACTIVE" },
  });

  const states = Object.fromEntries(SUBSCRIPTION_STATES.map((s) => [s, 0])) as Record<
    SubscriptionState,
    number
  >;
  states.FREE = companies - subs.length;
  const plans = new Map<
    string,
    { name: string; order: number; companies: number; paying: number; recurring: bigint }
  >();
  for (const s of subs) {
    const state = subscriptionState(s, now);
    states[state]++;
    const row = plans.get(s.plan.id) ?? {
      name: s.plan.name,
      order: s.plan.sortOrder,
      companies: 0,
      paying: 0,
      recurring: BigInt(0),
    };
    row.companies++;
    // Paying = a paid month that is running or just ended; open-ended plans were set by hand.
    if (s.periodEnd && (state === "ACTIVE" || state === "PAST_DUE")) {
      row.paying++;
      row.recurring += decimalToPaisa(s.plan.priceMonthly);
    }
    plans.set(s.plan.id, row);
  }
  const byMonth = new Map(paid.map((p) => [p.month, p]));
  return {
    months: months.map((month) => ({
      month,
      total: byMonth.get(month)?.total.toFixed(2) ?? "0.00",
      payments: Number(byMonth.get(month)?.n ?? 0),
    })),
    total12: paisaToTaka(paid.reduce((n, p) => n + decimalToPaisa(p.total), BigInt(0))),
    recurring: paisaToTaka([...plans.values()].reduce((n, p) => n + p.recurring, BigInt(0))),
    states,
    plans: [...plans.values()]
      .sort((a, b) => a.order - b.order)
      .map((p) => ({
        name: p.name,
        companies: p.companies,
        paying: p.paying,
        recurring: paisaToTaka(p.recurring),
      })),
    refunds: refunds.map((r) => ({
      id: r.id,
      tenant: r.tenant.name,
      invoice: r.invoice.number,
      amount: r.amount.toFixed(2),
      provider: r.provider,
      reference: r.reference,
      at: r.createdAt.toISOString(),
    })),
  };
}

/** The second payment of an invoice was sent back. */
export async function markRefunded(
  actor: AuditActor,
  id: string,
  note: string,
  meta: RequestMeta,
): Promise<void> {
  const payment = await unscopedDb.billingPayment.findUnique({
    where: { id },
    select: { tenantId: true, reference: true, amount: true },
  });
  if (!payment) throw new AppError("NOT_FOUND", "Payment not found");
  const { count } = await unscopedDb.billingPayment.updateMany({
    where: { id, status: "REFUND_DUE" },
    data: { status: "REFUNDED" },
  });
  if (!count) {
    throw new AppError("CONFLICT", "Nothing to refund", { reason: "wrong_status" });
  }
  await audit(actor, meta, {
    tenantId: payment.tenantId,
    entity: "BillingPayment",
    entityId: id,
    action: "billing.refunded",
    after: { reference: payment.reference, amount: payment.amount.toFixed(2), note },
  });
}
