/**
 * Daily DA/TA claims. The MPO submits a day; the server rebuilds the route from that day's valid
 * check-ins and prices it with the company rates (rules.ts), storing a snapshot of both. A line
 * manager whose territory scope covers the MPO, or Accounts/HR (national), approves or rejects;
 * a rejected or still-pending claim can be submitted again and is recalculated.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { addDays, dateToDay, dayToDate, dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { mpoIdsInScope } from "@/modules/samples/service";
import { getCompanySettings } from "@/modules/settings/service";
import { calcExpense, checkSubmit, orderRoute, type ExpenseRates } from "./rules";
import type {
  ExpenseDecisionData,
  ExpenseDto,
  ExpenseListQuery,
  ExpensePreview,
  ExpenseStatus,
  ExpenseSubmitData,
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
  };
}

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
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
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
  const month = q.month && {
    day: {
      gte: dayToDate(`${q.month}-01`),
      lt: dayToDate(`${addDays(`${q.month}-01`, 31).slice(0, 7)}-01`),
    },
  };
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
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${visible.mpoId} FOR UPDATE`;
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
  return toDto(await db.expense.findFirstOrThrow({ where: { id }, select }));
}
