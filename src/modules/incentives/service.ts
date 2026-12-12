/**
 * Live achievement per MPO, the incentive rule, calculated results and the leaderboard.
 *
 * An MPO is credited with the territory they hold on the month's reference day (the last day, or
 * today for the current month). Target = the territory's all-products target for the month, else
 * the sum of its product targets. Achieved = all sales of the territory in the month: PRIMARY from
 * imported invoices (SalesImport), SECONDARY from DELIVERED orders (by order day, Dhaka) - the same
 * figures as /targets.
 */
import type { SessionUser } from "@/lib/api";
import { auditMany, type RequestMeta } from "@/lib/audit";
import { addDays, dateToDay, dayToDate, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { achievementPct, sumMoney } from "@/modules/targets/rules";
import type { TargetType } from "@/modules/targets/schema";
import { changedAmount, computeIncentive, rank } from "./rules";
import { frozenError, latestDispute, lockPeriod, periodStatus } from "./periods";
import type {
  AchievementMonth,
  Breakdown,
  LeaderboardRow,
  Line,
  MpoAchievement,
  MpoDetail,
  ProductLine,
  RuleDto,
} from "./schema";

const ref = { select: { id: true, code: true, name: true } } as const;
type Ref = { id: string; code: string; name: string };
const money = (d: Prisma.Decimal | null | undefined) => (d ?? new Prisma.Decimal(0)).toFixed(2);
const line = (target: string, achieved: string): Line => ({
  target,
  achieved,
  pct: achievementPct(achieved, target),
});

/** First day, first day of next month, and the day whose assignments count. */
export function monthBounds(month: string) {
  const from = `${month}-01`;
  const to = `${addDays(from, 31).slice(0, 7)}-01`;
  const last = addDays(to, -1);
  const today = dhakaDate(new Date());
  const refDay = today < from ? from : today > last ? last : today;
  return { from, to, refDay, year: Number(month.slice(0, 4)), m: Number(month.slice(5)) };
}

// ---------- rule ----------

export async function getRule(): Promise<RuleDto | null> {
  const r = await db.incentiveRule.findFirst({
    select: {
      basis: true,
      thresholdPct: true,
      ratePct: true,
      updatedAt: true,
      approvedAt: true,
      updatedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
    },
  });
  return (
    r && {
      basis: r.basis as TargetType,
      thresholdPct: r.thresholdPct.toFixed(2),
      ratePct: r.ratePct.toFixed(2),
      updatedAt: r.updatedAt.toISOString(),
      updatedBy: r.updatedBy.name,
      approvedBy: r.approvedBy.name,
      approvedAt: r.approvedAt.toISOString(),
    }
  );
}

// ---------- achievement ----------

type Holder = { mpo: { id: string; name: string }; territory: Ref; areaId: string | null };

/** MPOs holding a territory in the viewer's scope on the reference day ("self": the viewer only). */
async function holders(viewer: SessionUser, refDay: string, self: boolean): Promise<Holder[]> {
  const scope = self ? null : await getTerritoryScope(viewer);
  const day = dayToDate(refDay);
  const rows = await db.territoryAssignment.findMany({
    where: {
      startDate: { lte: day },
      OR: [{ endDate: null }, { endDate: { gt: day } }],
      user: { deletedAt: null },
      ...(self && { userId: viewer.id }),
      ...(scope && !scope.all && { territoryId: { in: scope.territoryIds } }),
    },
    select: {
      user: { select: { id: true, name: true } },
      territory: { select: { id: true, code: true, name: true, parentId: true } },
    },
  });
  return rows
    .map((r) => ({
      mpo: r.user,
      territory: { id: r.territory.id, code: r.territory.code, name: r.territory.name },
      areaId: r.territory.parentId,
    }))
    .sort((a, b) => a.mpo.name.localeCompare(b.mpo.name));
}

type MonthTargets = Map<
  string,
  {
    all: string | null;
    products: { product: Ref; value: string; qty: number | null }[];
  }
>;

/** Month targets per "territory|TYPE". */
async function monthTargets(
  territoryIds: string[],
  year: number,
  m: number,
): Promise<MonthTargets> {
  const rows = await db.targetMonth.findMany({
    where: { month: m, target: { deletedAt: null, year, territoryId: { in: territoryIds } } },
    select: {
      value: true,
      qty: true,
      target: { select: { type: true, territoryId: true, product: ref } },
    },
  });
  const out: MonthTargets = new Map();
  for (const r of rows) {
    const k = `${r.target.territoryId}|${r.target.type}`;
    const e = out.get(k) ?? { all: null, products: [] };
    if (r.target.product)
      e.products.push({ product: r.target.product, value: money(r.value), qty: r.qty });
    else e.all = money(r.value);
    out.set(k, e);
  }
  return out;
}

const targetOf = (t: MonthTargets, territoryId: string, type: TargetType) => {
  const e = t.get(`${territoryId}|${type}`);
  if (!e) return "0.00";
  return e.all ?? sumMoney(e.products.map((p) => p.value));
};

const delivered = (from: string, to: string) => ({
  status: "DELIVERED" as const,
  orderedAt: { gte: dhakaDayStart(from), lt: dhakaDayStart(to) },
});

/** Territory totals for the month: primary and secondary achieved value. */
async function territoryTotals(territoryIds: string[], from: string, to: string) {
  const [primary, secondary] = await Promise.all([
    db.salesImport.groupBy({
      by: ["territoryId"],
      where: {
        territoryId: { in: territoryIds },
        invoiceDate: { gte: dayToDate(from), lt: dayToDate(to) },
      },
      _sum: { value: true },
    }),
    db.order.groupBy({
      by: ["territoryId"],
      where: { ...delivered(from, to), territoryId: { in: territoryIds } },
      _sum: { total: true },
    }),
  ]);
  return {
    primary: new Map(primary.map((g) => [g.territoryId, money(g._sum.value)])),
    secondary: new Map(secondary.map((g) => [g.territoryId, money(g._sum.total)])),
  };
}

export async function achievementMonth(
  viewer: SessionUser,
  month: string,
  opts: { self?: boolean } = {},
): Promise<AchievementMonth> {
  const { from, to, refDay, year, m } = monthBounds(month);
  const [rule, people] = await Promise.all([getRule(), holders(viewer, refDay, !!opts.self)]);
  const territoryIds = [...new Set(people.map((p) => p.territory.id))];
  const areaIds = [...new Set(people.map((p) => p.areaId).filter((x): x is string => !!x))];
  const [targets, totals, areas, results] = await Promise.all([
    monthTargets(territoryIds, year, m),
    territoryTotals(territoryIds, from, to),
    db.orgNode.findMany({ where: { id: { in: areaIds } }, select: ref.select }),
    db.incentiveResult.findMany({
      where: { month, mpoId: { in: people.map((p) => p.mpo.id) } },
      select: { mpoId: true, amount: true, calculatedAt: true },
    }),
  ]);
  const areaById = new Map(areas.map((a) => [a.id, a]));
  const resultBy = new Map(results.map((r) => [r.mpoId, r]));
  const rows: MpoAchievement[] = people.map((p) => {
    const t = p.territory.id;
    const primary = line(targetOf(targets, t, "PRIMARY"), totals.primary.get(t) ?? "0.00");
    const secondary = line(targetOf(targets, t, "SECONDARY"), totals.secondary.get(t) ?? "0.00");
    const basis = rule?.basis === "PRIMARY" ? primary : secondary;
    const r = resultBy.get(p.mpo.id);
    return {
      mpo: p.mpo,
      territory: p.territory,
      area: (p.areaId && areaById.get(p.areaId)) || null,
      primary,
      secondary,
      estimate: rule
        ? computeIncentive({ target: basis.target, achieved: basis.achieved, rule }).amount
        : null,
      calculated: r
        ? { amount: money(r.amount), calculatedAt: r.calculatedAt.toISOString() }
        : null,
    };
  });
  return { month, rule, rows };
}

/** Product lines of one territory and type: target vs achieved per product (with units). */
async function productLines(
  territoryId: string,
  type: TargetType,
  targets: MonthTargets,
  from: string,
  to: string,
): Promise<ProductLine[]> {
  const sold =
    type === "PRIMARY"
      ? (
          await db.salesImport.groupBy({
            by: ["productId"],
            where: { territoryId, invoiceDate: { gte: dayToDate(from), lt: dayToDate(to) } },
            _sum: { value: true, qty: true },
          })
        ).map((g) => ({ productId: g.productId, value: money(g._sum.value), qty: g._sum.qty ?? 0 }))
      : (
          await db.orderItem.groupBy({
            by: ["productId"],
            where: { order: { ...delivered(from, to), territoryId } },
            _sum: { lineTotal: true, qty: true },
          })
        ).map((g) => ({
          productId: g.productId,
          value: money(g._sum.lineTotal),
          qty: g._sum.qty ?? 0,
        }));
  const soldBy = new Map(sold.map((s) => [s.productId, s]));
  const planned = targets.get(`${territoryId}|${type}`)?.products ?? [];
  const lines: ProductLine[] = planned.map((p) => {
    const s = soldBy.get(p.product.id);
    soldBy.delete(p.product.id);
    return {
      product: p.product,
      ...line(p.value, s?.value ?? "0.00"),
      targetQty: p.qty,
      achievedQty: s?.qty ?? 0,
    };
  });
  // Products sold without a product target.
  if (soldBy.size) {
    const extra = await db.product.findMany({
      where: { id: { in: [...soldBy.keys()] } },
      select: ref.select,
    });
    for (const product of extra) {
      const s = soldBy.get(product.id)!;
      lines.push({ product, ...line("0.00", s.value), targetQty: null, achievedQty: s.qty });
    }
  }
  return lines.sort((a, b) => a.product.name.localeCompare(b.product.name));
}

async function breakdownFor(
  row: MpoAchievement,
  rule: RuleDto | null,
  month: string,
): Promise<Breakdown> {
  const { from, to, year, m } = monthBounds(month);
  const targets = await monthTargets([row.territory.id], year, m);
  const primary = await productLines(row.territory.id, "PRIMARY", targets, from, to);
  const secondary = await productLines(row.territory.id, "SECONDARY", targets, from, to);
  const basis = rule?.basis === "PRIMARY" ? row.primary : row.secondary;
  return {
    month,
    territory: row.territory,
    rule: rule && { basis: rule.basis, thresholdPct: rule.thresholdPct, ratePct: rule.ratePct },
    primary: { ...row.primary, products: primary },
    secondary: { ...row.secondary, products: secondary },
    incentive: rule
      ? computeIncentive({ target: basis.target, achieved: basis.achieved, rule })
      : null,
  };
}

/** One MPO's month: live breakdown and the calculated result. Others only within scope. */
export async function mpoDetail(
  viewer: SessionUser,
  month: string,
  mpoId = viewer.id,
): Promise<MpoDetail> {
  const self = mpoId === viewer.id;
  const live = await achievementMonth(viewer, month, { self });
  const row = live.rows.find((r) => r.mpo.id === mpoId);
  if (!row && !self) throw new AppError("NOT_FOUND", "Person not found");
  const result = await db.incentiveResult.findFirst({
    where: { mpoId, month },
    select: {
      amount: true,
      achievementPct: true,
      calculatedAt: true,
      breakdown: true,
      calculatedBy: { select: { name: true } },
      mpo: { select: { id: true, name: true } },
    },
  });
  const mpo =
    row?.mpo ??
    result?.mpo ??
    (await db.user.findFirstOrThrow({ where: { id: mpoId }, select: { id: true, name: true } }));
  const period = await db.incentivePeriod.findFirst({
    where: { month },
    select: { status: true, paidOn: true },
  });
  return {
    month,
    mpo,
    periodStatus: period?.status ?? "OPEN",
    paidOn: period?.paidOn ? dateToDay(period.paidOn) : null,
    dispute: await latestDispute(mpoId, month),
    live: row ? await breakdownFor(row, live.rule, month) : null,
    result: result && {
      amount: money(result.amount),
      achievementPct: result.achievementPct === null ? null : Number(result.achievementPct),
      calculatedAt: result.calculatedAt.toISOString(),
      calculatedBy: result.calculatedBy.name,
      breakdown: result.breakdown as unknown as Breakdown,
    },
  };
}

/**
 * Calculates and stores the month's incentive for every MPO in the actor's scope with the approved
 * rule. Figures are worked out first, then written in one transaction under the month's lock: a
 * frozen month is refused; recalculating a month needs a reason. Each run is kept (IncentiveRun)
 * and each result change is audited with its before/after amount.
 */
export async function calculateIncentives(
  actor: SessionUser,
  month: string,
  reason: string | null,
  meta: RequestMeta,
): Promise<{ count: number; changed: number; total: string }> {
  if (`${month}-01` > dhakaDate(new Date())) {
    throw new AppError("VALIDATION", "This month has not started", { reason: "future_month" });
  }
  if ((await periodStatus(month)) === "FROZEN") throw frozenError();
  const live = await achievementMonth(actor, month);
  const rule = live.rule;
  if (!rule) throw new AppError("VALIDATION", "No approved incentive rule", { reason: "no_rule" });
  const computed: { row: MpoAchievement; breakdown: Breakdown; basis: Line; amount: string }[] = [];
  for (const row of live.rows) {
    const breakdown = await breakdownFor(row, rule, month);
    const basis = rule.basis === "PRIMARY" ? row.primary : row.secondary;
    computed.push({ row, breakdown, basis, amount: breakdown.incentive!.amount });
  }
  const ids = live.rows.map((r) => r.mpo.id);
  const outcome = await db.$transaction(
    async (tx) => {
      if ((await lockPeriod(tx, month)) === "FROZEN") throw frozenError();
      const before = new Map(
        (
          await tx.incentiveResult.findMany({
            where: { month, mpoId: { in: ids } },
            select: { mpoId: true, amount: true },
          })
        ).map((r) => [r.mpoId, money(r.amount)]),
      );
      const calculatedBefore =
        before.size > 0 || (await tx.incentiveRun.count({ where: { month } })) > 0;
      if (calculatedBefore && !reason) {
        throw new AppError("VALIDATION", "Say why the month is recalculated", {
          reason: "reason_required",
        });
      }
      const saved = [];
      for (const c of computed) {
        const fields = {
          territoryId: c.row.territory.id,
          targetValue: c.basis.target,
          achievedValue: c.basis.achieved,
          achievementPct: c.basis.pct,
          amount: c.amount,
          breakdown: c.breakdown as unknown as Prisma.InputJsonValue,
          calculatedById: actor.id,
          calculatedAt: new Date(),
        };
        const r = await tx.incentiveResult.upsert({
          where: { tenantId_mpoId_month: { tenantId: actor.tenantId, mpoId: c.row.mpo.id, month } },
          create: { mpoId: c.row.mpo.id, month, ...fields },
          update: fields,
          select: { id: true },
        });
        saved.push({ id: r.id, c, before: before.get(c.row.mpo.id) });
      }
      const changed = saved.filter((x) => changedAmount(x.before, x.c.amount)).length;
      const total = sumMoney(computed.map((c) => c.amount));
      const run = await tx.incentiveRun.create({
        data: {
          month,
          basis: rule.basis,
          thresholdPct: rule.thresholdPct,
          ratePct: rule.ratePct,
          people: computed.length,
          changed,
          total,
          reason: calculatedBefore ? reason : null,
          runById: actor.id,
        },
        select: { id: true },
      });
      return { saved, changed, total, runId: run.id, recalculated: calculatedBefore };
    },
    { timeout: 60_000 },
  );
  await auditMany(actor, meta, [
    {
      entity: "IncentiveRun",
      entityId: outcome.runId,
      action: outcome.recalculated ? "incentive.recalculate" : "incentive.calculate",
      after: {
        month,
        basis: rule.basis,
        thresholdPct: rule.thresholdPct,
        ratePct: rule.ratePct,
        people: computed.length,
        changed: outcome.changed,
        total: outcome.total,
        reason: outcome.recalculated ? reason : null,
      },
    },
    ...outcome.saved
      .filter((x) => changedAmount(x.before, x.c.amount))
      .map((x) => ({
        entity: "IncentiveResult",
        entityId: x.id,
        action: "incentive.result",
        before: x.before === undefined ? undefined : { amount: x.before },
        after: {
          mpoId: x.c.row.mpo.id,
          month,
          basis: rule.basis,
          pct: x.c.basis.pct,
          amount: x.c.amount,
          runId: outcome.runId,
        },
      })),
  ]);
  return { count: computed.length, changed: outcome.changed, total: outcome.total };
}

/** Ranked MPOs, or areas (their MPOs' targets and sales added up), on one basis. */
export async function leaderboard(
  viewer: SessionUser,
  month: string,
  basis: TargetType,
  level: "MPO" | "AREA",
): Promise<LeaderboardRow[]> {
  const { rows } = await achievementMonth(viewer, month);
  const pick = (r: MpoAchievement) => (basis === "PRIMARY" ? r.primary : r.secondary);
  if (level === "MPO") {
    return rank(
      rows.map((r) => ({
        id: r.mpo.id,
        name: r.mpo.name,
        code: r.territory.code,
        people: 1,
        ...pick(r),
      })),
    );
  }
  const byArea = new Map<string, { area: Ref; people: number; t: string[]; a: string[] }>();
  // One territory counts once even if two people hold it on the reference day.
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.area) continue;
    const e = byArea.get(r.area.id) ?? { area: r.area, people: 0, t: [], a: [] };
    e.people += 1;
    if (!seen.has(r.territory.id)) {
      seen.add(r.territory.id);
      e.t.push(pick(r).target);
      e.a.push(pick(r).achieved);
    }
    byArea.set(r.area.id, e);
  }
  return rank(
    [...byArea.values()].map((e) => {
      const target = sumMoney(e.t);
      const achieved = sumMoney(e.a);
      return {
        id: e.area.id,
        name: e.area.name,
        code: e.area.code,
        people: e.people,
        ...line(target, achieved),
      };
    }),
  );
}
