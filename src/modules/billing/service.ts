/**
 * The company's own subscription (billing:manage): plan, paying for a month, invoices.
 * Paying is one month at a time; nothing renews by itself. Money is only ever counted after the
 * gateway confirms it (settlePayment), and every change of plan or invoice happens there.
 */
import { randomBytes } from "node:crypto";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake, type ListQuery } from "@/lib/pagination";
import { getPaymentGateway, setStubOutcome, stubPayments } from "@/lib/payments";
import { getTenantId } from "@/lib/tenant-context";
import { newRef } from "@/modules/orders/service";
import { currentPlan, usage } from "./access";
import { addMonth, parseFeatures, subscriptionState } from "./plans";
import type {
  BillingOverview,
  CheckoutResult,
  InvoiceDto,
  PaymentResult,
  PlanDto,
  Provider,
} from "./schema";

const DAY_MS = 86_400_000;
/** A month can be paid in advance, not more. */
const MAX_AHEAD_DAYS = 31;

const planSelect = {
  id: true,
  code: true,
  name: true,
  priceMonthly: true,
  maxUsers: true,
  maxMpos: true,
  features: true,
} as const;

export async function billingOverview(): Promise<BillingOverview> {
  const [plan, used, plans] = await Promise.all([
    currentPlan(),
    usage(),
    db.plan.findMany({
      where: { isActive: true, deletedAt: null },
      select: planSelect,
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  return {
    state: plan.state,
    subscribed: plan.subscribed && {
      code: plan.subscribed.code,
      name: plan.subscribed.name,
      periodEnd: plan.subscribed.periodEnd?.toISOString() ?? null,
    },
    active: { code: plan.rules.code, name: plan.rules.name },
    usage: used,
    plans: plans.map((p): PlanDto => ({
      code: p.code,
      name: p.name,
      priceMonthly: p.priceMonthly.toFixed(2),
      maxUsers: p.maxUsers,
      maxMpos: p.maxMpos,
      features: parseFeatures(p.features),
    })),
    canPay: stubPayments(),
  };
}

export async function listInvoices(
  query: ListQuery,
): Promise<{ items: InvoiceDto[]; total: number }> {
  const [rows, total] = await Promise.all([
    db.invoice.findMany({
      select: {
        id: true,
        number: true,
        planName: true,
        amount: true,
        status: true,
        createdAt: true,
        paidAt: true,
        periodStart: true,
        periodEnd: true,
        payments: { where: { status: "SUCCEEDED" }, select: { provider: true }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
      ...skipTake(query),
    }),
    db.invoice.count(),
  ]);
  return {
    items: rows.map(({ payments, ...r }) => ({
      ...r,
      amount: r.amount.toFixed(2),
      createdAt: r.createdAt.toISOString(),
      paidAt: r.paidAt?.toISOString() ?? null,
      periodStart: r.periodStart?.toISOString() ?? null,
      periodEnd: r.periodEnd?.toISOString() ?? null,
      provider: payments[0]?.provider ?? null,
    })),
    total,
  };
}

const conflict = (message: string, reason: string) => new AppError("CONFLICT", message, { reason });

/**
 * Starts paying one month of a plan: an OPEN invoice (reused when nothing changed) and a PENDING
 * payment at the gateway. The plan changes only when the payment is confirmed.
 */
export async function startCheckout(
  actor: SessionUser,
  data: { planCode: string; provider: Provider },
  meta: RequestMeta,
): Promise<CheckoutResult> {
  if (!stubPayments()) {
    throw conflict("Online payment is not set up", "no_gateway");
  }
  const gateway = getPaymentGateway(data.provider);
  const [plan, sub, used, customer] = await Promise.all([
    db.plan.findFirst({
      where: { code: data.planCode, isActive: true, deletedAt: null },
      select: planSelect,
    }),
    db.subscription.findFirst({
      where: { endDate: null },
      select: { planId: true, status: true, periodEnd: true },
    }),
    usage(),
    db.user.findFirstOrThrow({
      where: { id: actor.id },
      select: { name: true, email: true, phone: true },
    }),
  ]);
  if (!plan) throw new AppError("NOT_FOUND", "Plan not found");
  if (!plan.priceMonthly.gt(0)) throw conflict("This plan is free", "free_plan");
  if (
    (plan.maxUsers !== null && used.users > plan.maxUsers) ||
    (plan.maxMpos !== null && used.mpos > plan.maxMpos)
  ) {
    throw conflict("The company is larger than this plan allows", "over_limit");
  }
  const now = new Date();
  if (sub?.planId === plan.id && subscriptionState(sub, now) === "ACTIVE") {
    const ahead = sub.periodEnd ? sub.periodEnd.getTime() - now.getTime() : Infinity;
    if (ahead > MAX_AHEAD_DAYS * DAY_MS) throw conflict("Already paid", "already_paid");
  }

  const amount = plan.priceMonthly.toFixed(2);
  const reference = `PR${randomBytes(12).toString("hex").toUpperCase()}`;
  const invoice = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${getTenantId()} FOR NO KEY UPDATE`;
    const open = await tx.invoice.findMany({
      where: { status: "OPEN" },
      select: { id: true, number: true, planId: true, amount: true },
    });
    const same = open.find((i) => i.planId === plan.id && i.amount.toFixed(2) === amount);
    await tx.invoice.updateMany({
      where: { status: "OPEN", NOT: { id: same?.id } },
      data: { status: "VOID" },
    });
    const row =
      same ??
      (await tx.invoice.create({
        data: {
          number: newRef(now, "INV-"),
          planId: plan.id,
          planName: plan.name,
          amount,
          createdById: actor.id,
        },
        select: { id: true, number: true },
      }));
    await tx.billingPayment.create({
      data: { invoiceId: row.id, provider: data.provider, reference, amount },
    });
    return row;
  });
  await audit(actor, meta, {
    entity: "Invoice",
    entityId: invoice.id,
    action: "billing.checkout",
    after: { number: invoice.number, plan: plan.code, amount, provider: data.provider, reference },
  });

  try {
    const session = await gateway.createCheckout({
      reference,
      amount,
      description: `${plan.name} · ${invoice.number}`,
      customer,
    });
    if (session.gatewayRef) {
      await db.billingPayment.update({
        where: { reference },
        data: { gatewayRef: session.gatewayRef },
      });
    }
    return { reference, redirectUrl: session.redirectUrl };
  } catch (err) {
    console.error("[billing] gateway checkout failed", err);
    await db.billingPayment.update({ where: { reference }, data: { status: "FAILED" } });
    throw conflict("The payment gateway did not answer", "gateway_down");
  }
}

/** Stub gateway only: the payer's choice on /subscription/pay. */
export async function stubOutcome(reference: string, paid: boolean): Promise<void> {
  if (!stubPayments()) throw new AppError("NOT_FOUND", "Not found");
  const p = await db.billingPayment.findFirst({
    where: { reference, status: "PENDING" },
    select: { id: true },
  });
  if (!p) throw new AppError("NOT_FOUND", "Payment not found");
  await setStubOutcome(reference, paid);
}

/** What the stub page shows; null = unknown, finished or not the stub. */
export async function pendingPayment(
  reference: string,
): Promise<{ amount: string; planName: string; provider: Provider } | null> {
  if (!stubPayments()) return null;
  const p = await db.billingPayment.findFirst({
    where: { reference, status: "PENDING" },
    select: { amount: true, provider: true, invoice: { select: { planName: true } } },
  });
  return p && { amount: p.amount.toFixed(2), provider: p.provider, planName: p.invoice.planName };
}

/**
 * Asks the gateway about a payment and, once it is paid, marks the invoice and gives the company
 * its month. Safe to call again (browser return, retry, later a gateway callback): only the first
 * call that finds the payment PENDING does anything.
 */
export async function settlePayment(
  actor: SessionUser,
  reference: string,
  meta: RequestMeta,
): Promise<PaymentResult> {
  const payment = await db.billingPayment.findFirst({
    where: { reference },
    select: {
      id: true,
      status: true,
      provider: true,
      gatewayRef: true,
      amount: true,
      invoice: { select: { id: true, number: true, planId: true, planName: true } },
    },
  });
  if (!payment) throw new AppError("NOT_FOUND", "Payment not found");
  const { invoice } = payment;
  const result = (status: PaymentResult["status"]): PaymentResult => ({
    reference,
    status,
    planName: invoice.planName,
  });
  if (payment.status !== "PENDING") return result(payment.status);

  const verified = await getPaymentGateway(payment.provider).verify({
    reference,
    gatewayRef: payment.gatewayRef,
  });
  if (verified.status === "PENDING") return result("PENDING");
  if (verified.status === "FAILED") {
    await db.billingPayment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: { status: "FAILED", settledAt: new Date() },
    });
    return result("FAILED");
  }
  if (verified.amount !== payment.amount.toFixed(2)) {
    console.error("[billing] paid amount differs from the invoice", { reference });
    throw conflict("The paid amount does not match", "amount_mismatch");
  }

  const now = new Date();
  const outcome = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${getTenantId()} FOR NO KEY UPDATE`;
    const fresh = await tx.billingPayment.findFirstOrThrow({
      where: { id: payment.id },
      select: { status: true, invoice: { select: { status: true } } },
    });
    if (fresh.status !== "PENDING") return { status: fresh.status, changed: false } as const;
    const settled = { gatewayRef: verified.gatewayRef, settledAt: now };
    // Paid twice (two tabs, two attempts): keep the record, give nothing extra.
    if (fresh.invoice.status === "PAID") {
      await tx.billingPayment.update({
        where: { id: payment.id },
        data: { ...settled, status: "REFUND_DUE" },
      });
      return { status: "REFUND_DUE", changed: true } as const;
    }

    const sub = await tx.subscription.findFirst({
      where: { endDate: null },
      select: { id: true, planId: true, status: true, periodEnd: true },
    });
    const state = subscriptionState(sub, now);
    const renew =
      sub?.planId === invoice.planId &&
      sub.periodEnd &&
      (state === "ACTIVE" || state === "PAST_DUE");
    // A renewal continues where the paid month ends; a new plan starts now.
    const from = renew ? sub.periodEnd! : now;
    const to = addMonth(from);
    if (renew) {
      await tx.subscription.update({ where: { id: sub.id }, data: { periodEnd: to } });
    } else {
      if (sub) await tx.subscription.update({ where: { id: sub.id }, data: { endDate: now } });
      await tx.subscription.create({
        data: { planId: invoice.planId, status: "ACTIVE", startDate: now, periodEnd: to },
      });
    }
    // A voided invoice whose payment still went through counts too: the money arrived.
    await tx.invoice.update({
      where: { id: invoice.id },
      data: { status: "PAID", paidAt: now, periodStart: from, periodEnd: to },
    });
    await tx.billingPayment.update({
      where: { id: payment.id },
      data: { ...settled, status: "SUCCEEDED" },
    });
    return { status: "SUCCEEDED", changed: true, to } as const;
  });
  if (outcome.changed) {
    await audit(actor, meta, {
      entity: "Invoice",
      entityId: invoice.id,
      action: outcome.status === "SUCCEEDED" ? "billing.paid" : "billing.refund_due",
      after: {
        number: invoice.number,
        plan: invoice.planName,
        amount: verified.amount,
        reference,
        ...("to" in outcome && { paidUntil: outcome.to }),
      },
    });
  }
  return result(outcome.status);
}
