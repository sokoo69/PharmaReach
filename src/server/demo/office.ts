import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { decideExpense, submitExpense } from "@/modules/expenses/service";
import { createDispute, freezeMonth, markPaid } from "@/modules/incentives/periods";
import { decideProposal, proposeRule } from "@/modules/incentives/policy";
import { calculateIncentives } from "@/modules/incentives/service";
import { createLeave, decideLeave } from "@/modules/leave/service";
import { fromPaisa } from "@/modules/orders/rules";
import { approveReturn, createReturn } from "@/modules/returns/service";
import { getMyCount, submitCount } from "@/modules/samples/reconcile";
import { runStockAlerts } from "@/modules/stock-alerts/service";
import { EVEN_WEIGHTS } from "@/modules/targets/rules";
import { createTarget } from "@/modules/targets/service";
import { saveMyPlan, submitMyPlan } from "@/modules/tour-plans/service";
import { assessVisit } from "@/modules/visit-risk/assess";
import { getNextBest } from "@/server/ai/service";
import { actorOf, DEMO_META as meta, isWorkday, monthOf, recentDays } from "./context";
import type { DemoContext } from "./context";
import { userWithRole } from "./people";

/** Records whose figures are worked out by the app itself: made through its own services. */

const as = (ctx: DemoContext, role: SystemRoleKey, index = 0) =>
  actorOf(
    ctx,
    userWithRole(ctx, role, index),
    role === "SUPER_ADMIN" ? PERMISSIONS : SYSTEM_ROLES[role].permissions,
  );

/** Yearly targets a little above the current pace, so some people are ahead and some behind. */
async function seedTargets(ctx: DemoContext): Promise<void> {
  const nsm = as(ctx, "NATIONAL_SALES_MANAGER");
  const years = [
    ...new Set([monthOf(ctx, -ctx.months), monthOf(ctx, 0)].map((m) => m.slice(0, 4))),
  ];
  for (const [i, t] of ctx.territories.entries()) {
    const [secondary, primary] = await Promise.all([
      db.order.aggregate({
        where: { territoryId: t.id, status: "DELIVERED" },
        _sum: { total: true },
      }),
      db.salesImport.aggregate({ where: { territoryId: t.id }, _sum: { value: true } }),
    ]);
    const yearly = (sum: { toFixed(n: number): string } | null) => {
      const monthly = BigInt((sum?.toFixed(2) ?? "0").replace(".", "")) / BigInt(ctx.months);
      const paisa = Number((monthly * BigInt(12 * (92 + i * 5))) / BigInt(100));
      return fromPaisa(Math.max(1_000_000, Math.round(paisa / 100_000) * 100_000));
    };
    for (const year of years)
      for (const type of ["PRIMARY", "SECONDARY"] as const)
        await createTarget(
          nsm,
          {
            type,
            year: Number(year),
            territoryId: t.id,
            productId: null,
            annualValue: yearly(type === "PRIMARY" ? primary._sum.value : secondary._sum.total),
            annualQty: null,
            weights: [...EVEN_WEIGHTS],
          },
          meta,
        );
  }
}

/** A rule both sides agreed on, one paid month, one calculated month with an open dispute. */
async function seedIncentives(ctx: DemoContext): Promise<void> {
  const accounts = as(ctx, "ACCOUNTS_HR");
  const nsm = as(ctx, "NATIONAL_SALES_MANAGER");
  const proposal = await proposeRule(
    accounts,
    { basis: "SECONDARY", thresholdPct: "80", ratePct: "2.5", note: "Yearly policy" },
    meta,
  );
  await decideProposal(nsm, proposal.id, { decision: "APPROVE", note: null }, meta);
  const paid = monthOf(ctx, -2);
  await calculateIncentives(accounts, paid, null, meta);
  await freezeMonth(accounts, paid, meta);
  await markPaid(accounts, { month: paid, paidOn: ctx.today, reference: "PAYROLL-DEMO" }, meta);
  const last = monthOf(ctx, -1);
  await calculateIncentives(accounts, last, null, meta);
  await createDispute(as(ctx, "MPO"), last, "One delivery is missing from my sales", meta);
}

async function seedPeopleRequests(ctx: DemoContext): Promise<void> {
  const mpo = as(ctx, "MPO");
  const manager = as(ctx, "AREA_MANAGER");
  const leave = (from: number, reason: string) =>
    createLeave(
      mpo,
      {
        type: "CASUAL",
        startDate: addDays(ctx.today, from),
        endDate: addDays(ctx.today, from + 1),
        reason,
      },
      meta,
    );
  const approved = await leave(12, "Family event");
  await decideLeave(manager, approved.id, { decision: "APPROVE", note: null }, meta);
  await leave(25, "Personal work");

  const days = recentDays(ctx, 8).filter((d) => d < ctx.today && isWorkday(d));
  for (const [i, day] of days.slice(-4).entries()) {
    const claim = await submitExpense(mpo, { day, note: null }, meta);
    if (i === 0) await decideExpense(manager, claim.id, { decision: "APPROVE", note: null }, meta);
    if (i === 1)
      await decideExpense(manager, claim.id, { decision: "REJECT", note: "Check the route" }, meta);
  }

  const next = monthOf(ctx, 1);
  const t = ctx.territories[0];
  const items = Array.from({ length: 28 }, (_, i) => `${next}-${String(i + 1).padStart(2, "0")}`)
    .filter(isWorkday)
    .flatMap((date, i) =>
      [0, 1, 2, 3].map((n) => ({
        date,
        doctorId: t.doctors[(i * 4 + n) % t.doctors.length].id,
        pharmacyId: null,
      })),
    );
  await saveMyPlan(mpo, next, items, meta);
  await submitMyPlan(mpo, next, meta);
}

async function seedReturns(ctx: DemoContext): Promise<void> {
  const mpo = as(ctx, "MPO");
  const pharmacies = ctx.territories[0].pharmacies;
  const claim = (pharmacyId: string, product: number) =>
    createReturn(
      mpo,
      {
        pharmacyId,
        orderId: null,
        note: "Damaged in transport",
        lines: [
          {
            productId: ctx.products[product].id,
            batchNo: `${ctx.products[product].code}-A1`,
            expiry: addDays(ctx.today, 500),
            qty: 20,
            condition: "DAMAGED",
          },
        ],
      },
      meta,
    );
  const first = await claim(pharmacies[0].id, 0);
  await approveReturn(as(ctx, "DEPOT_MANAGER"), first.id, { note: null }, meta);
  await claim(pharmacies[1].id, 1);
}

/** Flagged visits, sample counts, stock alerts, suggestions and the notifications they send. */
async function seedSignals(ctx: DemoContext): Promise<void> {
  const invalid = await db.dcr.findMany({
    where: { valid: false, checkOutAt: { not: null } },
    select: { id: true },
    orderBy: { checkInAt: "desc" },
    take: 12,
  });
  for (const v of invalid) await assessVisit(v.id);

  const mpo = as(ctx, "MPO");
  const { held } = await getMyCount(mpo);
  // Four units short on the first batch: enough for a mismatch alert.
  const lines = held.map((h, i) => ({
    batchId: h.batch.id,
    counted: i === 0 ? Math.max(0, h.qty - 4) : h.qty,
  }));
  await submitCount(mpo, { lines, note: "Counted at home" }, meta);

  await runStockAlerts(ctx.now);
  for (const t of ctx.territories) await getNextBest(t.mpoId, ctx.now);
}

export async function seedOffice(ctx: DemoContext): Promise<void> {
  await seedTargets(ctx);
  await seedIncentives(ctx);
  await seedPeopleRequests(ctx);
  await seedReturns(ctx);
  await seedSignals(ctx);
}
