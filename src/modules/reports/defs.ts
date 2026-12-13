import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { decimalToPaisa } from "@/lib/money";
import { getTenantId } from "@/lib/tenant-context";
import { holders, territories, territoryFilter, type ReportContext } from "./context";
import { money, monthsIn, pct, proratedTarget, ratio } from "./rules";
import type { ReportColumn, ReportKey, ReportRow } from "./schema";

/**
 * Report definitions (docs/ARCHITECTURE.md "Reports"). Each declares its columns and runs inside
 * the report context: range, territory scope. Secondary sales = DELIVERED orders by order time,
 * primary sales = SalesImport by invoice day (as on /targets and /incentives).
 */
export type ReportDef = {
  columns: ReportColumn[];
  run: (ctx: ReportContext) => Promise<{ rows: ReportRow[]; totals: ReportRow | null }>;
};

const ZERO = BigInt(0);
const inIds = (ids: string[]) => ({ in: ids });
const sumBig = (xs: Iterable<bigint>) => {
  let s = ZERO;
  for (const x of xs) s += x;
  return s;
};
const sumNum = (xs: Iterable<number>) => {
  let s = 0;
  for (const x of xs) s += x;
  return s;
};
const delivered = (ctx: ReportContext) => ({
  status: "DELIVERED" as const,
  orderedAt: { gte: ctx.instants.gte, lt: ctx.instants.lt },
});

// ── Doctor coverage ─────────────────────────────────────────────────────────────────────────────

/** Per MPO: doctors in their territory and how many they visited in the range (A class apart). */
const doctorCoverage: ReportDef = {
  columns: [
    { key: "mpo", type: "text" },
    { key: "territory", type: "text" },
    { key: "doctors", type: "int" },
    { key: "visited", type: "int" },
    { key: "coveragePct", type: "pct" },
    { key: "aDoctors", type: "int" },
    { key: "aVisited", type: "int" },
    { key: "aCoveragePct", type: "pct" },
    { key: "doctorCalls", type: "int" },
  ],
  async run(ctx) {
    const people = await holders(ctx);
    const territoryIds = [...new Set(people.map((p) => p.territory.id))];
    const [doctors, visits] = await Promise.all([
      db.doctor.findMany({
        where: { territoryId: inIds(territoryIds), deletedAt: null },
        select: { id: true, territoryId: true, doctorClass: true },
      }),
      db.dcr.groupBy({
        by: ["mpoId", "doctorId"],
        where: {
          mpoId: inIds(people.map((p) => p.id)),
          doctorId: { not: null },
          checkInAt: ctx.instants,
        },
        _count: { _all: true },
      }),
    ]);
    const acc = { doctors: 0, visited: 0, a: 0, aVisited: 0, calls: 0 };
    const rows = people.map((p) => {
      const mine = doctors.filter((d) => d.territoryId === p.territory.id);
      const seen = new Map(
        visits.filter((v) => v.mpoId === p.id).map((v) => [v.doctorId!, v._count._all]),
      );
      const visited = mine.filter((d) => seen.has(d.id));
      const a = mine.filter((d) => d.doctorClass === "A");
      const aVisited = a.filter((d) => seen.has(d.id));
      const calls = sumNum(seen.values());
      acc.doctors += mine.length;
      acc.visited += visited.length;
      acc.a += a.length;
      acc.aVisited += aVisited.length;
      acc.calls += calls;
      return {
        id: p.id,
        mpo: p.name,
        territory: p.territory.code,
        doctors: mine.length,
        visited: visited.length,
        coveragePct: pct(visited.length, mine.length),
        aDoctors: a.length,
        aVisited: aVisited.length,
        aCoveragePct: pct(aVisited.length, a.length),
        doctorCalls: calls,
      };
    });
    return {
      rows,
      totals: {
        id: "total",
        doctors: acc.doctors,
        visited: acc.visited,
        coveragePct: pct(acc.visited, acc.doctors),
        aDoctors: acc.a,
        aVisited: acc.aVisited,
        aCoveragePct: pct(acc.aVisited, acc.a),
        doctorCalls: acc.calls,
      },
    };
  },
};

// ── Call average ────────────────────────────────────────────────────────────────────────────────

type CallStats = { mpoId: string; calls: bigint; days: bigint; doctor: bigint; valid: bigint };

/** Per MPO: field days (days with a call), calls, calls per field day, doctor / pharmacy split. */
const callAverage: ReportDef = {
  columns: [
    { key: "mpo", type: "text" },
    { key: "territory", type: "text" },
    { key: "fieldDays", type: "int" },
    { key: "calls", type: "int" },
    { key: "avgCalls", type: "decimal" },
    { key: "doctorCalls", type: "int" },
    { key: "pharmacyCalls", type: "int" },
    { key: "validCalls", type: "int" },
    { key: "validPct", type: "pct" },
  ],
  async run(ctx) {
    const people = await holders(ctx);
    const ids = people.map((p) => p.id);
    // Raw SQL is not tenant-scoped by the db helper: filter on tenantId explicitly. checkInAt holds
    // UTC without saying so: name UTC first, then convert.
    const stats = ids.length
      ? await db.$queryRaw<CallStats[]>`
          SELECT "mpoId",
                 COUNT(*) AS calls,
                 COUNT(DISTINCT ("checkInAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka')::date) AS days,
                 COUNT("doctorId") AS doctor,
                 COUNT(*) FILTER (WHERE valid) AS valid
          FROM "Dcr"
          WHERE "tenantId" = ${getTenantId()}
            AND "mpoId" IN (${Prisma.join(ids)})
            AND "checkInAt" >= ${ctx.instants.gte} AND "checkInAt" < ${ctx.instants.lt}
          GROUP BY "mpoId"`
      : [];
    const by = new Map(stats.map((s) => [s.mpoId, s]));
    const acc = { days: 0, calls: 0, doctor: 0, valid: 0 };
    const rows = people.map((p) => {
      const s = by.get(p.id);
      const calls = Number(s?.calls ?? 0);
      const days = Number(s?.days ?? 0);
      const doctor = Number(s?.doctor ?? 0);
      const valid = Number(s?.valid ?? 0);
      acc.days += days;
      acc.calls += calls;
      acc.doctor += doctor;
      acc.valid += valid;
      return {
        id: p.id,
        mpo: p.name,
        territory: p.territory.code,
        fieldDays: days,
        calls,
        avgCalls: ratio(calls, days),
        doctorCalls: doctor,
        pharmacyCalls: calls - doctor,
        validCalls: valid,
        validPct: pct(valid, calls),
      };
    });
    return {
      rows,
      totals: {
        id: "total",
        fieldDays: acc.days,
        calls: acc.calls,
        avgCalls: ratio(acc.calls, acc.days),
        doctorCalls: acc.doctor,
        pharmacyCalls: acc.calls - acc.doctor,
        validCalls: acc.valid,
        validPct: pct(acc.valid, acc.calls),
      },
    };
  },
};

// ── Product-wise sales ──────────────────────────────────────────────────────────────────────────

/** Per product: secondary (delivered orders) and primary (distributor invoices) qty and value. */
const productSales: ReportDef = {
  columns: [
    { key: "product", type: "text" },
    { key: "secondaryQty", type: "int" },
    { key: "secondaryValue", type: "money" },
    { key: "primaryQty", type: "int" },
    { key: "primaryValue", type: "money" },
    { key: "totalValue", type: "money" },
    { key: "sharePct", type: "pct" },
  ],
  async run(ctx) {
    const [secondary, primary] = await Promise.all([
      db.orderItem.groupBy({
        by: ["productId"],
        where: { order: { ...delivered(ctx), ...territoryFilter(ctx) } },
        _sum: { qty: true, lineTotal: true },
      }),
      db.salesImport.groupBy({
        by: ["productId"],
        where: { invoiceDate: ctx.days, ...territoryFilter(ctx) },
        _sum: { qty: true, value: true },
      }),
    ]);
    const ids = [...new Set([...secondary, ...primary].map((r) => r.productId))];
    const products = await db.product.findMany({
      where: { id: inIds(ids) },
      select: { id: true, code: true, name: true },
    });
    const sec = new Map(secondary.map((r) => [r.productId, r._sum]));
    const pri = new Map(primary.map((r) => [r.productId, r._sum]));
    const lines = products.map((p) => {
      const s = sec.get(p.id);
      const q = pri.get(p.id);
      const sv = decimalToPaisa(s?.lineTotal);
      const pv = decimalToPaisa(q?.value);
      return { p, sq: s?.qty ?? 0, sv, pq: q?.qty ?? 0, pv, total: sv + pv };
    });
    const grand = sumBig(lines.map((l) => l.total));
    lines.sort((a, b) =>
      b.total > a.total ? 1 : b.total < a.total ? -1 : a.p.code.localeCompare(b.p.code),
    );
    const rows = lines.map((l) => ({
      id: l.p.id,
      product: `${l.p.code} · ${l.p.name}`,
      secondaryQty: l.sq,
      secondaryValue: money(l.sv),
      primaryQty: l.pq,
      primaryValue: money(l.pv),
      totalValue: money(l.total),
      sharePct: pct(l.total, grand),
    }));
    return {
      rows,
      totals: {
        id: "total",
        secondaryQty: sumNum(lines.map((l) => l.sq)),
        secondaryValue: money(sumBig(lines.map((l) => l.sv))),
        primaryQty: sumNum(lines.map((l) => l.pq)),
        primaryValue: money(sumBig(lines.map((l) => l.pv))),
        totalValue: money(grand),
        sharePct: grand ? 100 : null,
      },
    };
  },
};

// ── Territory comparison ────────────────────────────────────────────────────────────────────────

/** Secondary target per "territoryId|YYYY-MM" in paisa (all-products target, else the products' sum). */
async function secondaryTargets(ctx: ReportContext, territoryIds: string[]) {
  const months = monthsIn(ctx.from, ctx.to);
  const years = [...new Set(months.map((m) => Number(m.month.slice(0, 4))))];
  const rows = await db.targetMonth.findMany({
    where: {
      target: {
        deletedAt: null,
        type: "SECONDARY",
        year: { in: years },
        territoryId: inIds(territoryIds),
      },
    },
    select: {
      month: true,
      value: true,
      target: { select: { year: true, territoryId: true, productId: true } },
    },
  });
  const all = new Map<string, bigint>();
  const products = new Map<string, bigint>();
  for (const r of rows) {
    const k = `${r.target.territoryId}|${r.target.year}-${String(r.month).padStart(2, "0")}`;
    const v = decimalToPaisa(r.value);
    if (r.target.productId) products.set(k, (products.get(k) ?? ZERO) + v);
    else all.set(k, v);
  }
  const out = new Map<string, Map<string, bigint>>();
  for (const k of new Set([...all.keys(), ...products.keys()])) {
    const [territoryId, month] = k.split("|") as [string, string];
    const m = out.get(territoryId) ?? new Map<string, bigint>();
    m.set(month, all.get(k) ?? products.get(k) ?? ZERO);
    out.set(territoryId, m);
  }
  return out;
}

/** Per territory: secondary target (prorated to the range) vs sales, primary, orders, calls. */
const territoryComparison: ReportDef = {
  columns: [
    { key: "territory", type: "text" },
    { key: "area", type: "text" },
    { key: "mpo", type: "text" },
    { key: "target", type: "money" },
    { key: "secondaryValue", type: "money" },
    { key: "achievementPct", type: "pct" },
    { key: "primaryValue", type: "money" },
    { key: "orders", type: "int" },
    { key: "calls", type: "int" },
  ],
  async run(ctx) {
    const [terrs, people] = await Promise.all([territories(ctx), holders(ctx)]);
    const ids = terrs.map((t) => t.id);
    const [targets, secondary, primary, calls] = await Promise.all([
      secondaryTargets(ctx, ids),
      db.order.groupBy({
        by: ["territoryId"],
        where: { ...delivered(ctx), territoryId: inIds(ids) },
        _sum: { total: true },
        _count: { _all: true },
      }),
      db.salesImport.groupBy({
        by: ["territoryId"],
        where: { invoiceDate: ctx.days, territoryId: inIds(ids) },
        _sum: { value: true },
      }),
      db.dcr.groupBy({
        by: ["mpoId"],
        where: { mpoId: inIds(people.map((p) => p.id)), checkInAt: ctx.instants },
        _count: { _all: true },
      }),
    ]);
    const sec = new Map(secondary.map((r) => [r.territoryId, r]));
    const pri = new Map(primary.map((r) => [r.territoryId, decimalToPaisa(r._sum.value)]));
    const callsBy = new Map(calls.map((c) => [c.mpoId, c._count._all]));
    const acc = { target: ZERO, sec: ZERO, pri: ZERO, orders: 0, calls: 0 };
    const rows = terrs.map((t) => {
      const team = people.filter((p) => p.territory.id === t.id);
      const target = proratedTarget(targets.get(t.id) ?? new Map(), ctx.from, ctx.to);
      const s = sec.get(t.id);
      const sv = decimalToPaisa(s?._sum.total);
      const pv = pri.get(t.id) ?? ZERO;
      const orders = s?._count._all ?? 0;
      const c = sumNum(team.map((p) => callsBy.get(p.id) ?? 0));
      acc.target += target;
      acc.sec += sv;
      acc.pri += pv;
      acc.orders += orders;
      acc.calls += c;
      return {
        id: t.id,
        territory: `${t.code} · ${t.name}`,
        area: t.parent?.code ?? null,
        mpo: team.map((p) => p.name).join(", ") || null,
        target: money(target),
        secondaryValue: money(sv),
        achievementPct: pct(sv, target),
        primaryValue: money(pv),
        orders,
        calls: c,
      };
    });
    return {
      rows,
      totals: {
        id: "total",
        target: money(acc.target),
        secondaryValue: money(acc.sec),
        achievementPct: pct(acc.sec, acc.target),
        primaryValue: money(acc.pri),
        orders: acc.orders,
        calls: acc.calls,
      },
    };
  },
};

// ── Sample utilization ──────────────────────────────────────────────────────────────────────────

/** Per MPO: monthly allocation plan, samples received, issued to doctors, returned; issued / received. */
const sampleUtilization: ReportDef = {
  columns: [
    { key: "mpo", type: "text" },
    { key: "territory", type: "text" },
    { key: "planned", type: "int" },
    { key: "received", type: "int" },
    { key: "issued", type: "int" },
    { key: "returned", type: "int" },
    { key: "doctorsGiven", type: "int" },
    { key: "utilizationPct", type: "pct" },
  ],
  async run(ctx) {
    const people = await holders(ctx);
    const ids = people.map((p) => p.id);
    const months = monthsIn(ctx.from, ctx.to).map((m) => m.month);
    const [plan, ledger, doctors] = await Promise.all([
      db.sampleAllocation.groupBy({
        by: ["mpoId"],
        where: { mpoId: inIds(ids), month: { in: months } },
        _sum: { qty: true },
      }),
      db.sampleLedger.groupBy({
        by: ["mpoId", "type"],
        where: {
          mpoId: inIds(ids),
          type: { in: ["ALLOCATE", "ISSUE", "RETURN"] },
          createdAt: ctx.instants,
        },
        _sum: { qty: true },
      }),
      db.sampleLedger.groupBy({
        by: ["mpoId", "doctorId"],
        where: {
          mpoId: inIds(ids),
          type: "ISSUE",
          doctorId: { not: null },
          createdAt: ctx.instants,
        },
      }),
    ]);
    const planBy = new Map(plan.map((p) => [p.mpoId, p._sum.qty ?? 0]));
    const led = (mpoId: string, type: string) =>
      Math.abs(ledger.find((l) => l.mpoId === mpoId && l.type === type)?._sum.qty ?? 0);
    const acc = { planned: 0, received: 0, issued: 0, returned: 0, doctors: 0 };
    const rows = people.map((p) => {
      const planned = planBy.get(p.id) ?? 0;
      const received = led(p.id, "ALLOCATE");
      const issued = led(p.id, "ISSUE");
      const returned = led(p.id, "RETURN");
      const given = doctors.filter((d) => d.mpoId === p.id).length;
      acc.planned += planned;
      acc.received += received;
      acc.issued += issued;
      acc.returned += returned;
      acc.doctors += given;
      return {
        id: p.id,
        mpo: p.name,
        territory: p.territory.code,
        planned,
        received,
        issued,
        returned,
        doctorsGiven: given,
        utilizationPct: pct(issued, received),
      };
    });
    return {
      rows,
      totals: {
        id: "total",
        planned: acc.planned,
        received: acc.received,
        issued: acc.issued,
        returned: acc.returned,
        doctorsGiven: acc.doctors,
        utilizationPct: pct(acc.issued, acc.received),
      },
    };
  },
};

// ── Expense vs sales ────────────────────────────────────────────────────────────────────────────

/** Per MPO: approved + reimbursed DA/TA against their delivered secondary sales. */
const expenseSales: ReportDef = {
  columns: [
    { key: "mpo", type: "text" },
    { key: "territory", type: "text" },
    { key: "expense", type: "money" },
    { key: "pendingExpense", type: "money" },
    { key: "sales", type: "money" },
    { key: "ratioPct", type: "pct" },
  ],
  async run(ctx) {
    const people = await holders(ctx);
    const ids = people.map((p) => p.id);
    const [expenses, sales] = await Promise.all([
      db.expense.groupBy({
        by: ["mpoId", "status"],
        where: {
          mpoId: inIds(ids),
          day: ctx.days,
          status: { in: ["APPROVED", "REIMBURSED", "SUBMITTED"] },
        },
        _sum: { total: true },
      }),
      db.order.groupBy({
        by: ["mpoId"],
        where: { ...delivered(ctx), mpoId: inIds(ids) },
        _sum: { total: true },
      }),
    ]);
    const salesBy = new Map(sales.map((s) => [s.mpoId, decimalToPaisa(s._sum.total)]));
    const acc = { expense: ZERO, pending: ZERO, sales: ZERO };
    const rows = people.map((p) => {
      const mine = expenses.filter((e) => e.mpoId === p.id);
      const expense = sumBig(
        mine.filter((e) => e.status !== "SUBMITTED").map((e) => decimalToPaisa(e._sum.total)),
      );
      const pending = sumBig(
        mine.filter((e) => e.status === "SUBMITTED").map((e) => decimalToPaisa(e._sum.total)),
      );
      const s = salesBy.get(p.id) ?? ZERO;
      acc.expense += expense;
      acc.pending += pending;
      acc.sales += s;
      return {
        id: p.id,
        mpo: p.name,
        territory: p.territory.code,
        expense: money(expense),
        pendingExpense: money(pending),
        sales: money(s),
        ratioPct: pct(expense, s, 2),
      };
    });
    return {
      rows,
      totals: {
        id: "total",
        expense: money(acc.expense),
        pendingExpense: money(acc.pending),
        sales: money(acc.sales),
        ratioPct: pct(acc.expense, acc.sales, 2),
      },
    };
  },
};

export const REPORTS: Record<ReportKey, ReportDef> = {
  "doctor-coverage": doctorCoverage,
  "call-average": callAverage,
  "product-sales": productSales,
  "territory-comparison": territoryComparison,
  "sample-utilization": sampleUtilization,
  "expense-sales": expenseSales,
};
