/**
 * Daily DA/TA claims. The MPO submits a day; the server rebuilds the route from that day's valid
 * check-ins and prices it with the company rates (rules.ts), storing a snapshot of both. A line
 * manager whose territory scope covers the MPO, or Accounts/HR (national), approves or rejects;
 * a rejected or still-pending claim can be submitted again and is recalculated.
 */
import type { SessionUser } from "@/lib/api";
import { audit, auditMany, type RequestMeta } from "@/lib/audit";
import { addDays, dateToDay, dayToDate, dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { mpoIdsInScope } from "@/modules/samples/service";
import { getCompanySettings } from "@/modules/settings/service";
import { notify } from "@/modules/notifications/notify";
import { managerOf } from "@/modules/notifications/recipients";
import {
  calcExpense,
  checkSubmit,
  orderRoute,
  summarize,
  type ExpenseRates,
  type SummaryGroup,
} from "./rules";
import type {
  ExpenseDecisionData,
  ExpenseDto,
  ExpenseListQuery,
  ExpensePreview,
  ExpenseStatus,
  ExpenseSubmitData,
  ExpenseSummary,
  ReimburseData,
  RouteSnapshot,
  RouteStopDto,
} from "./schema";

const today = () => dhakaDate(new Date());

const select = {
  id: true,
  day: true,
  visits: true,
  km: true,
  outstation: true,
  daAmount: true,
  taAmount: true,
  total: true,
  route: true,
  note: true,
  status: true,
  submittedAt: true,
  decidedAt: true,
  decisionNote: true,
  mpo: { select: { id: true, name: true } },
  decidedBy: { select: { name: true } },
  reimbursedBy: { select: { name: true } },
  reimbursedOn: true,
  reimbursementRef: true,
} satisfies Prisma.ExpenseSelect;
type Row = Prisma.ExpenseGetPayload<{ select: typeof select }>;

/** A stop without its coordinates (kept in the snapshot for audit, not sent to the UI). */
const publicStop = (s: RouteStopDto): RouteStopDto => ({
  dcrId: s.dcrId,
  name: s.name,
  kind: s.kind,
  at: s.at,
  legKm: s.legKm,
});

function toDto(r: Row): ExpenseDto {
  const route = r.route as unknown as RouteSnapshot;
  return {
    id: r.id,
    mpo: r.mpo,
    day: dateToDay(r.day),
    visits: r.visits,
    km: r.km.toFixed(1),
    routeKm: route.routeKm,
    capped: route.capped,
    outstation: r.outstation,
    da: r.daAmount.toFixed(2),
    ta: r.taAmount.toFixed(2),
    total: r.total.toFixed(2),
    stops: route.stops.map(publicStop),
    note: r.note,
    status: r.status as ExpenseStatus,
    submittedAt: r.submittedAt.toISOString(),
    decidedBy: r.decidedBy?.name ?? null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
    reimbursedBy: r.reimbursedBy?.name ?? null,
    reimbursedOn: r.reimbursedOn ? dateToDay(r.reimbursedOn) : null,
    reimbursementRef: r.reimbursementRef,
  };
}

/** First and last+1 day of a "YYYY-MM" month, as @db.Date bounds. */
const monthRange = (month: string) => ({
  gte: dayToDate(`${month}-01`),
  lt: dayToDate(`${addDays(`${month}-01`, 31).slice(0, 7)}-01`),
});

const ratesOf = (s: Awaited<ReturnType<typeof getCompanySettings>>): ExpenseRates => ({
  daHeadquarter: s.daHeadquarter,
  daOutstation: s.daOutstation,
  outstationKm: s.outstationKm,
  taPerKm: s.taPerKm,
  maxKmPerDay: s.maxKmPerDay,
});

/** The MPO's check-ins on a Dhaka day: valid ones make the route, in time order. */
async function dayRoute(mpoId: string, day: string) {
  const rows = await db.dcr.findMany({
    where: { mpoId, checkInAt: { gte: dhakaDayStart(day), lt: dhakaDayEnd(day) } },
    select: {
      id: true,
      valid: true,
      checkInAt: true,
      checkInLat: true,
      checkInLng: true,
      doctor: { select: { name: true } },
      pharmacy: { select: { name: true } },
    },
    orderBy: { checkInAt: "asc" },
  });
  const valid = orderRoute(
    rows
      .filter((r) => r.valid)
      .map((r) => ({
        dcrId: r.id,
        name: r.doctor?.name ?? r.pharmacy?.name ?? "",
        kind: (r.doctor ? "doctor" : "pharmacy") as RouteStopDto["kind"],
        at: r.checkInAt.toISOString(),
        lat: r.checkInLat,
        lng: r.checkInLng,
      })),
  );
  return { valid, invalid: rows.length - valid.length };
}

async function priceDay(mpoId: string, day: string) {
  const [settings, route] = await Promise.all([getCompanySettings(), dayRoute(mpoId, day)]);
  const rates = ratesOf(settings);
  const calc = calcExpense(route.valid, rates);
  const stops = route.valid.map((s, i) => ({ ...s, legKm: i === 0 ? null : calc.legs[i - 1] }));
  return { rates, calc, stops, invalid: route.invalid };
}

/** The viewer's own day: what it comes to now, and the claim already sent. */
export async function previewExpense(user: SessionUser, day: string): Promise<ExpensePreview> {
  const [priced, existing] = await Promise.all([
    priceDay(user.id, day),
    db.expense.findFirst({ where: { mpoId: user.id, day: dayToDate(day) }, select }),
  ]);
  return {
    day,
    rates: priced.rates,
    calc: priced.calc,
    stops: priced.stops.map(publicStop),
    invalidVisits: priced.invalid,
    existing: existing && toDto(existing),
  };
}

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

export async function submitExpense(
  user: SessionUser,
  data: ExpenseSubmitData,
  meta: RequestMeta,
): Promise<ExpenseDto> {
  const { rates, calc, stops } = await priceDay(user.id, data.day);
  const day = dayToDate(data.day);
  const fields = {
    visits: calc.visits,
    km: calc.km,
    outstation: calc.outstation,
    daAmount: calc.da,
    taAmount: calc.ta,
    total: calc.total,
    rates: rates as unknown as Prisma.InputJsonValue,
    route: {
      stops,
      routeKm: calc.routeKm,
      capped: calc.capped,
    } satisfies RouteSnapshot as unknown as Prisma.InputJsonValue,
    note: data.note,
    status: "SUBMITTED" as const,
    submittedAt: new Date(),
    decidedById: null,
    decidedAt: null,
    decisionNote: null,
  };
  const result = await db.$transaction(async (tx: Tx) => {
    // One submission at a time per person, so a decision cannot slip between check and write.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const current = await tx.expense.findFirst({
      where: { mpoId: user.id, day },
      select: { id: true, status: true, total: true },
    });
    const check = checkSubmit({
      day: data.day,
      today: today(),
      visits: calc.visits,
      status: current?.status ?? null,
    });
    if (!check.ok) {
      throw new AppError(
        check.reason === "already_approved" ? "CONFLICT" : "VALIDATION",
        "This expense cannot be submitted",
        { reason: check.reason },
      );
    }
    const row = current
      ? await tx.expense.update({ where: { id: current.id }, data: fields, select: { id: true } })
      : await tx.expense.create({
          data: { mpoId: user.id, day, ...fields },
          select: { id: true },
        });
    return {
      id: row.id,
      before: current && { status: current.status, total: current.total.toFixed(2) },
    };
  });
  await audit(user, meta, {
    entity: "Expense",
    entityId: result.id,
    action: "expense.submit",
    before: result.before ?? undefined,
    after: {
      day: data.day,
      visits: calc.visits,
      km: calc.km,
      da: calc.da,
      ta: calc.ta,
      total: calc.total,
      note: data.note,
    },
  });
  await notify({
    type: "expense.submitted",
    to: async () => [await managerOf(user.id)],
    params: { name: user.name ?? "", day: data.day, total: calc.total },
    actorId: user.id,
  });
  return toDto(await db.expense.findFirstOrThrow({ where: { id: result.id }, select }));
}

/** Claims of people whose territory (today) is in the viewer's scope; national: everyone. */
async function othersWhere(viewer: SessionUser): Promise<Prisma.ExpenseWhereInput> {
  const scope = await getTerritoryScope(viewer);
  if (scope.all) return {};
  return { mpoId: { in: await mpoIdsInScope(scope.territoryIds) } };
}

/** Own rows plus those of people in scope. (An empty `{}` inside OR matches nothing in Prisma.) */
async function withOwn(viewer: SessionUser): Promise<Prisma.ExpenseWhereInput> {
  const others = await othersWhere(viewer);
  return Object.keys(others).length ? { OR: [{ mpoId: viewer.id }, others] } : {};
}

export async function listExpenses(
  viewer: SessionUser,
  q: ExpenseListQuery,
  canSeeOthers: boolean,
): Promise<{ items: ExpenseDto[]; total: number; totalAmount: string }> {
  const who: Prisma.ExpenseWhereInput =
    q.mine || !canSeeOthers ? { mpoId: viewer.id } : await withOwn(viewer);
  const month = q.month && { day: monthRange(q.month) };
  const where: Prisma.ExpenseWhereInput = {
    AND: [
      who,
      {
        ...(q.status && { status: q.status }),
        ...month,
        ...(q.q && { mpo: { name: { contains: q.q, mode: "insensitive" } } }),
      },
    ],
  };
  const [rows, total, sum] = await Promise.all([
    db.expense.findMany({
      where,
      select,
      orderBy: [{ status: "desc" }, { day: "desc" }, { mpo: { name: "asc" } }],
      ...skipTake(q),
    }),
    db.expense.count({ where }),
    db.expense.aggregate({ where, _sum: { total: true } }),
  ]);
  return {
    items: rows.map(toDto),
    total,
    totalAmount: (sum._sum.total ?? new Prisma.Decimal(0)).toFixed(2),
  };
}

export async function decideExpense(
  viewer: SessionUser,
  id: string,
  data: ExpenseDecisionData,
  meta: RequestMeta,
): Promise<ExpenseDto> {
  const visible = await db.expense.findFirst({
    where: { AND: [{ id }, await othersWhere(viewer)] },
    select: { id: true, mpoId: true },
  });
  if (!visible) throw new AppError("NOT_FOUND", "Expense not found");
  if (visible.mpoId === viewer.id) {
    throw new AppError("FORBIDDEN", "You cannot decide your own expense", {
      reason: "own_request",
    });
  }
  const status = data.decision === "APPROVE" ? "APPROVED" : "REJECTED";
  const total = await db.$transaction(async (tx: Tx) => {
    // Same lock as submission: the MPO cannot resubmit (change the amounts) mid-decision.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${visible.mpoId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const current = await tx.expense.findFirstOrThrow({
      where: { id },
      select: { status: true, total: true },
    });
    if (current.status !== "SUBMITTED") {
      throw new AppError("CONFLICT", "This expense was already decided", {
        reason: "wrong_status",
        status: current.status,
      });
    }
    await tx.expense.update({
      where: { id },
      data: { status, decidedById: viewer.id, decidedAt: new Date(), decisionNote: data.note },
    });
    return current.total.toFixed(2);
  });
  await audit(viewer, meta, {
    entity: "Expense",
    entityId: id,
    action: data.decision === "APPROVE" ? "expense.approve" : "expense.reject",
    before: { status: "SUBMITTED" },
    after: { status, total, note: data.note },
  });
  const dto = toDto(await db.expense.findFirstOrThrow({ where: { id }, select }));
  await notify({
    type: status === "APPROVED" ? "expense.approved" : "expense.rejected",
    to: [visible.mpoId],
    params: { day: dto.day, total },
    actorId: viewer.id,
  });
  return dto;
}

/**
 * Per-MPO totals for a month: own claims, or everyone in scope for approvers and Accounts.
 * Grouped in SQL, added up in paisa (rules.summarize).
 */
export async function expenseSummary(
  viewer: SessionUser,
  month: string,
  canSeeOthers: boolean,
): Promise<ExpenseSummary> {
  const who = canSeeOthers ? await withOwn(viewer) : { mpoId: viewer.id };
  const groups = await db.expense.groupBy({
    by: ["mpoId", "status"],
    where: { AND: [who, { day: monthRange(month) }] },
    _count: { _all: true },
    _sum: { km: true, daAmount: true, taAmount: true, total: true },
  });
  const zero = new Prisma.Decimal(0);
  const flat = groups.map((g): SummaryGroup => ({
    mpoId: g.mpoId,
    status: g.status as SummaryGroup["status"],
    count: g._count._all,
    km: (g._sum.km ?? zero).toFixed(1),
    da: (g._sum.daAmount ?? zero).toFixed(2),
    ta: (g._sum.taAmount ?? zero).toFixed(2),
    total: (g._sum.total ?? zero).toFixed(2),
  }));
  const rows = summarize(flat);
  const ids = rows.map((r) => r.mpoId);
  const now = dayToDate(today());
  const [people, territories] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    db.territoryAssignment.findMany({
      where: {
        userId: { in: ids },
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gt: now } }],
      },
      select: { userId: true, territory: { select: { code: true } } },
    }),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const codes = new Map(territories.map((t) => [t.userId, t.territory.code]));
  // Everyone together: the same addition over all groups.
  const [all] = summarize(flat.map((g) => ({ ...g, mpoId: "" })));
  const totals: ExpenseSummary["totals"] = {
    counts: all?.counts ?? { SUBMITTED: 0, APPROVED: 0, REJECTED: 0, REIMBURSED: 0 },
    days: all?.days ?? 0,
    km: all?.km ?? "0.0",
    da: all?.da ?? "0.00",
    ta: all?.ta ?? "0.00",
    total: all?.total ?? "0.00",
    pending: all?.pending ?? "0.00",
    payable: all?.payable ?? "0.00",
    reimbursed: all?.reimbursed ?? "0.00",
  };
  return {
    month,
    rows: rows
      .map((r) => ({
        ...r,
        mpo: { id: r.mpoId, name: names.get(r.mpoId) ?? "" },
        territory: codes.get(r.mpoId) ?? null,
      }))
      .sort((a, b) => a.mpo.name.localeCompare(b.mpo.name)),
    totals,
  };
}

/**
 * Accounts pays out every APPROVED claim of one MPO in a month: all become REIMBURSED with the
 * payment day and reference, in one transaction under the MPO's row lock (so no claim changes
 * between reading and marking). Pending claims are left for the manager.
 */
export async function reimburseExpenses(
  viewer: SessionUser,
  data: ReimburseData,
  meta: RequestMeta,
): Promise<{ count: number; total: string }> {
  if (data.paidOn > today()) {
    throw new AppError("VALIDATION", "Payment day is in the future", { reason: "future_day" });
  }
  if (data.mpoId === viewer.id) {
    throw new AppError("FORBIDDEN", "You cannot reimburse yourself", { reason: "own_request" });
  }
  const visible = await db.expense.findFirst({
    where: { AND: [{ mpoId: data.mpoId }, await othersWhere(viewer)] },
    select: { id: true },
  });
  if (!visible) throw new AppError("NOT_FOUND", "No claims for this person");
  const where = { mpoId: data.mpoId, day: monthRange(data.month), status: "APPROVED" as const };
  const paid = await db.$transaction(async (tx: Tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${data.mpoId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const claims = await tx.expense.findMany({
      where,
      select: { id: true, day: true, total: true },
    });
    if (!claims.length) {
      throw new AppError("CONFLICT", "Nothing approved to reimburse", {
        reason: "nothing_to_reimburse",
      });
    }
    await tx.expense.updateMany({
      where: { id: { in: claims.map((c) => c.id) }, status: "APPROVED" },
      data: {
        status: "REIMBURSED",
        reimbursedById: viewer.id,
        reimbursedAt: new Date(),
        reimbursedOn: dayToDate(data.paidOn),
        reimbursementRef: data.reference,
      },
    });
    return claims;
  });
  const total = paid.reduce((s, c) => s.add(c.total), new Prisma.Decimal(0)).toFixed(2);
  await auditMany(
    viewer,
    meta,
    paid.map((c) => ({
      entity: "Expense",
      entityId: c.id,
      action: "expense.reimburse",
      before: { status: "APPROVED" },
      after: {
        status: "REIMBURSED",
        day: dateToDay(c.day),
        total: c.total.toFixed(2),
        paidOn: data.paidOn,
        reference: data.reference,
      },
    })),
  );
  await notify({
    type: "expense.reimbursed",
    to: [data.mpoId],
    params: { month: data.month, total },
    actorId: viewer.id,
  });
  return { count: paid.length, total };
}
