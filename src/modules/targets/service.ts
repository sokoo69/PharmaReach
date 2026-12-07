/**
 * Sales targets per territory (and product), annual with a 12-month split, and their achievement:
 * PRIMARY = imported distributor sales (SalesImport, by invoice day); SECONDARY = DELIVERED pharmacy
 * orders (by order day, Dhaka). Readers see territories in their scope; target:manage edits.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope, inScope } from "@/modules/assignments/scope";
import { achievementPct, isEven, splitTarget, sumMoney, type MonthSplit } from "./rules";
import type {
  SaleDto,
  SalesListQuery,
  TargetCreateData,
  TargetDto,
  TargetListQuery,
  TargetOptions,
  TargetType,
  TargetUpdateData,
} from "./schema";

const ref = { select: { id: true, code: true, name: true } } as const;
const select = {
  id: true,
  type: true,
  year: true,
  annualValue: true,
  annualQty: true,
  weights: true,
  territory: ref,
  product: ref,
  months: { select: { month: true, value: true, qty: true }, orderBy: { month: "asc" } },
} satisfies Prisma.TargetSelect;
type Row = Prisma.TargetGetPayload<{ select: typeof select }>;

const pad = (m: number) => String(m).padStart(2, "0");
/** [first day, first day after] of a month or a whole year, as "YYYY-MM-DD". */
function periodDays(year: number, month?: number): [string, string] {
  if (!month) return [`${year}-01-01`, `${year + 1}-01-01`];
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  return [`${year}-${pad(month)}-01`, next];
}

type Achieved = { value: string; qty: number };
const zero: Achieved = { value: "0.00", qty: 0 };
const key = (territoryId: string, productId: string | null) => `${territoryId}|${productId ?? ""}`;

/**
 * Achievement per (territory, product) and per (territory, all products) in the period, for the
 * given targets only (bounded by the page).
 */
async function achievements(
  type: TargetType,
  rows: Row[],
  [from, to]: [string, string],
): Promise<Map<string, Achieved>> {
  const out = new Map<string, Achieved>();
  const territoryIds = [...new Set(rows.map((r) => r.territory.id))];
  if (!territoryIds.length) return out;
  const add = (k: string, value: Prisma.Decimal | null, qty: number | null) => {
    const prev = out.get(k) ?? zero;
    out.set(k, {
      value: sumMoney([prev.value, (value ?? new Prisma.Decimal(0)).toFixed(2)]),
      qty: prev.qty + (qty ?? 0),
    });
  };
  if (type === "PRIMARY") {
    const groups = await db.salesImport.groupBy({
      by: ["territoryId", "productId"],
      where: {
        territoryId: { in: territoryIds },
        invoiceDate: { gte: dayToDate(from), lt: dayToDate(to) },
      },
      _sum: { value: true, qty: true },
    });
    for (const g of groups) {
      add(key(g.territoryId, g.productId), g._sum.value, g._sum.qty);
      add(key(g.territoryId, null), g._sum.value, g._sum.qty);
    }
    return out;
  }
  const delivered = {
    status: "DELIVERED" as const,
    orderedAt: { gte: dhakaDayStart(from), lt: dhakaDayStart(to) },
  };
  const totals = await db.order.groupBy({
    by: ["territoryId"],
    where: { ...delivered, territoryId: { in: territoryIds } },
    _sum: { total: true },
  });
  for (const g of totals) add(key(g.territoryId, null), g._sum.total, 0);
  // Product lines: one grouped query per territory that has product targets on this page.
  const withProducts = [...new Set(rows.filter((r) => r.product).map((r) => r.territory.id))];
  for (const territoryId of withProducts) {
    const lines = await db.orderItem.groupBy({
      by: ["productId"],
      where: { order: { ...delivered, territoryId } },
      _sum: { lineTotal: true, qty: true },
    });
    for (const l of lines) add(key(territoryId, l.productId), l._sum.lineTotal, l._sum.qty);
  }
  return out;
}

function toDto(r: Row, period: TargetDto["period"]): TargetDto {
  const weights = r.weights as number[];
  return {
    id: r.id,
    type: r.type as TargetType,
    year: r.year,
    territory: r.territory,
    product: r.product,
    annualValue: r.annualValue.toFixed(2),
    annualQty: r.annualQty,
    weights,
    even: isEven(weights),
    months: r.months.map((m): MonthSplit => ({
      month: m.month,
      value: m.value.toFixed(2),
      qty: m.qty,
    })),
    period,
  };
}

function periodOf(r: Row, achieved: Map<string, Achieved>, month?: number): TargetDto["period"] {
  const months = month ? r.months.filter((m) => m.month === month) : r.months;
  const value = sumMoney(months.map((m) => m.value.toFixed(2)));
  const qty = r.annualQty === null ? null : months.reduce((s, m) => s + (m.qty ?? 0), 0);
  const a = achieved.get(key(r.territory.id, r.product?.id ?? null)) ?? zero;
  return {
    value,
    qty,
    achievedValue: a.value,
    achievedQty: r.product ? a.qty : null,
    pct: achievementPct(a.value, value),
  };
}

async function scopeWhere(viewer: SessionUser): Promise<Prisma.TargetWhereInput> {
  const scope = await getTerritoryScope(viewer);
  return scope.all ? {} : { territoryId: { in: scope.territoryIds } };
}

export async function listTargets(
  viewer: SessionUser,
  q: TargetListQuery,
): Promise<{ items: TargetDto[]; total: number }> {
  const where: Prisma.TargetWhereInput = {
    AND: [
      await scopeWhere(viewer),
      {
        deletedAt: null,
        year: q.year,
        type: q.type,
        ...(q.territoryId && { territoryId: q.territoryId }),
        ...(q.productId && { productId: q.productId === "all" ? null : q.productId }),
        ...(q.q && {
          OR: [
            { territory: { name: { contains: q.q, mode: "insensitive" } } },
            { territory: { code: { contains: q.q, mode: "insensitive" } } },
            { product: { name: { contains: q.q, mode: "insensitive" } } },
          ],
        }),
      },
    ],
  };
  const [rows, total] = await Promise.all([
    db.target.findMany({
      where,
      select,
      orderBy: [{ territory: { code: "asc" } }, { product: { name: "asc" } }],
      ...skipTake(q),
    }),
    db.target.count({ where }),
  ]);
  const achieved = await achievements(q.type, rows, periodDays(q.year, q.month));
  return { items: rows.map((r) => toDto(r, periodOf(r, achieved, q.month))), total };
}

async function findTarget(viewer: SessionUser, id: string): Promise<Row> {
  const row = await db.target.findFirst({
    where: { AND: [{ id, deletedAt: null }, await scopeWhere(viewer)] },
    select,
  });
  if (!row) throw new AppError("NOT_FOUND", "Target not found");
  return row;
}

async function dtoOf(viewer: SessionUser, id: string): Promise<TargetDto> {
  const row = await findTarget(viewer, id);
  const achieved = await achievements(row.type as TargetType, [row], periodDays(row.year));
  return toDto(row, periodOf(row, achieved));
}

const monthsData = (data: TargetUpdateData) =>
  splitTarget({ annualValue: data.annualValue, annualQty: data.annualQty, weights: data.weights });

const isUniqueClash = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

export async function createTarget(
  actor: SessionUser,
  data: TargetCreateData,
  meta: RequestMeta,
): Promise<TargetDto> {
  const scope = await getTerritoryScope(actor);
  const [territory, product] = await Promise.all([
    db.orgNode.findFirst({
      where: { id: data.territoryId, type: "TERRITORY", deletedAt: null },
      select: { id: true },
    }),
    data.productId
      ? db.product.findFirst({
          where: { id: data.productId, deletedAt: null },
          select: { id: true },
        })
      : null,
  ]);
  if (!territory || !inScope(scope, territory.id)) {
    throw new AppError("VALIDATION", "Choose a territory", { field: "territoryId" });
  }
  if (data.productId && !product) {
    throw new AppError("VALIDATION", "Choose a product", { field: "productId" });
  }
  const months = monthsData(data);
  let id: string;
  try {
    id = await db.$transaction(async (tx) => {
      const row = await tx.target.create({
        data: {
          type: data.type,
          year: data.year,
          territoryId: data.territoryId,
          productId: data.productId,
          annualValue: data.annualValue,
          annualQty: data.annualQty,
          weights: data.weights,
          createdById: actor.id,
        },
        select: { id: true },
      });
      await tx.targetMonth.createMany({
        data: months.map((m) => ({ targetId: row.id, ...m })),
      });
      return row.id;
    });
  } catch (err) {
    if (isUniqueClash(err)) {
      throw new AppError("CONFLICT", "A target already exists for this", { reason: "duplicate" });
    }
    throw err;
  }
  await audit(actor, meta, {
    entity: "Target",
    entityId: id,
    action: "target.create",
    after: { ...data, months },
  });
  return dtoOf(actor, id);
}

/** New figures: the months are split again from the new annual numbers and weights. */
export async function updateTarget(
  actor: SessionUser,
  id: string,
  data: TargetUpdateData,
  meta: RequestMeta,
): Promise<TargetDto> {
  const before = await findTarget(actor, id);
  if (data.annualQty !== null && !before.product) {
    throw new AppError("VALIDATION", "Units need a product target", { field: "annualQty" });
  }
  const months = monthsData(data);
  await db.$transaction(async (tx) => {
    await tx.target.update({
      where: { id },
      data: { annualValue: data.annualValue, annualQty: data.annualQty, weights: data.weights },
    });
    for (const m of months) {
      await tx.targetMonth.update({
        where: { targetId_month: { targetId: id, month: m.month } },
        data: { value: m.value, qty: m.qty },
      });
    }
  });
  await audit(actor, meta, {
    entity: "Target",
    entityId: id,
    action: "target.update",
    before: {
      annualValue: before.annualValue.toFixed(2),
      annualQty: before.annualQty,
      weights: before.weights,
      months: before.months.map((m) => ({ month: m.month, value: m.value.toFixed(2), qty: m.qty })),
    },
    after: { ...data, months },
  });
  return dtoOf(actor, id);
}

/** Soft delete; a new target for the same slot can then be created. */
export async function deleteTarget(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const row = await findTarget(actor, id);
  await db.target.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(actor, meta, {
    entity: "Target",
    entityId: id,
    action: "target.delete",
    before: {
      type: row.type,
      year: row.year,
      territory: row.territory.code,
      product: row.product?.code ?? null,
      annualValue: row.annualValue.toFixed(2),
    },
  });
}

export async function getTargetOptions(viewer: SessionUser): Promise<TargetOptions> {
  const scope = await getTerritoryScope(viewer);
  const [territories, products, distributors] = await Promise.all([
    db.orgNode.findMany({
      where: {
        type: "TERRITORY",
        deletedAt: null,
        ...(!scope.all && { id: { in: scope.territoryIds } }),
      },
      select: ref.select,
      orderBy: { code: "asc" },
    }),
    db.product.findMany({
      where: { deletedAt: null },
      select: ref.select,
      orderBy: { name: "asc" },
    }),
    db.distributor.findMany({
      where: { deletedAt: null },
      select: ref.select,
      orderBy: { code: "asc" },
    }),
  ]);
  return { territories, products, distributors };
}

/** Imported primary-sale lines in the viewer's territories, newest invoice first. */
export async function listPrimarySales(
  viewer: SessionUser,
  q: SalesListQuery,
): Promise<{ items: SaleDto[]; total: number; totalValue: string }> {
  const scope = await getTerritoryScope(viewer);
  const range = q.month && periodDays(Number(q.month.slice(0, 4)), Number(q.month.slice(5)));
  const where: Prisma.SalesImportWhereInput = {
    ...(!scope.all && { territoryId: { in: scope.territoryIds } }),
    ...(q.territoryId && {
      AND: [{ territoryId: q.territoryId }],
    }),
    ...(q.distributorId && { distributorId: q.distributorId }),
    ...(q.productId && { productId: q.productId }),
    ...(range && { invoiceDate: { gte: dayToDate(range[0]), lt: dayToDate(range[1]) } }),
    ...(q.q && { invoiceNo: { contains: q.q, mode: "insensitive" } }),
  };
  const [rows, total, sum] = await Promise.all([
    db.salesImport.findMany({
      where,
      select: {
        id: true,
        invoiceNo: true,
        invoiceDate: true,
        qty: true,
        value: true,
        createdAt: true,
        distributor: ref,
        territory: ref,
        product: ref,
      },
      orderBy: [{ invoiceDate: "desc" }, { invoiceNo: "asc" }],
      ...skipTake(q),
    }),
    db.salesImport.count({ where }),
    db.salesImport.aggregate({ where, _sum: { value: true } }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      invoiceNo: r.invoiceNo,
      invoiceDate: dateToDay(r.invoiceDate),
      distributor: r.distributor,
      territory: r.territory,
      product: r.product,
      qty: r.qty,
      value: r.value.toFixed(2),
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    totalValue: (sum._sum.value ?? new Prisma.Decimal(0)).toFixed(2),
  };
}
