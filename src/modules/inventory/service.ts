import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { addDays, dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import { depotInScope, depotWhere, getDepotScope, type DepotScope } from "@/modules/depots/scope";
import { checkAdjust, checkReceive, NEAR_EXPIRY_DAYS, stockState } from "./rules";
import type {
  AdjustData,
  InventoryOptions,
  ReceiveData,
  StockItemDto,
  StockListQuery,
  StockMovementDto,
} from "./schema";

const today = () => dhakaDate(new Date());
const ref = { select: { id: true, code: true, name: true } } as const;

const select = {
  id: true,
  batchNo: true,
  expiry: true,
  qty: true,
  updatedAt: true,
  depot: ref,
  product: ref,
} satisfies Prisma.StockItemSelect;
type Row = Prisma.StockItemGetPayload<{ select: typeof select }>;

function toDto(r: Row, now = today()): StockItemDto {
  const expiry = dateToDay(r.expiry);
  return {
    id: r.id,
    depot: r.depot,
    product: r.product,
    batchNo: r.batchNo,
    expiry,
    qty: r.qty,
    state: stockState(expiry, r.qty, now),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** SQL for each stock state (mirrors rules.stockState). */
function stateWhere(state: StockListQuery["state"], now: string): Prisma.StockItemWhereInput {
  const t = dayToDate(now);
  const near = dayToDate(addDays(now, NEAR_EXPIRY_DAYS));
  switch (state) {
    case "out_of_stock":
      return { qty: 0 };
    case "expired":
      return { qty: { gt: 0 }, expiry: { lte: t } };
    case "near_expiry":
      return { qty: { gt: 0 }, expiry: { gt: t, lte: near } };
    case "ok":
      return { qty: { gt: 0 }, expiry: { gt: near } };
    default:
      return {};
  }
}

function listWhere(scope: DepotScope, q: StockListQuery): Prisma.StockItemWhereInput {
  const depot = q.depotId
    ? { depotId: depotInScope(scope, q.depotId) ? q.depotId : "__none__" }
    : depotWhere(scope);
  return {
    ...depot,
    ...(q.productId && { productId: q.productId }),
    ...(q.inStockOnly && q.state !== "out_of_stock" && { qty: { gt: 0 } }),
    ...stateWhere(q.state, today()),
    ...(q.q && {
      OR: [
        { batchNo: { contains: q.q, mode: "insensitive" } },
        { product: { name: { contains: q.q, mode: "insensitive" } } },
        { product: { code: { contains: q.q, mode: "insensitive" } } },
      ],
    }),
  };
}

/** Stock lines in the user's depots, soonest expiry first; total units of the whole filter. */
export async function listStock(
  user: SessionUser,
  q: StockListQuery,
): Promise<{ items: StockItemDto[]; total: number; units: number }> {
  const where = listWhere(await getDepotScope(user), q);
  const [rows, total, sum] = await Promise.all([
    db.stockItem.findMany({
      where,
      select,
      orderBy: [{ expiry: "asc" }, { product: { name: "asc" } }],
      ...skipTake(q),
    }),
    db.stockItem.count({ where }),
    db.stockItem.aggregate({ where, _sum: { qty: true } }),
  ]);
  const now = today();
  return { items: rows.map((r) => toDto(r, now)), total, units: sum._sum.qty ?? 0 };
}

async function findItem(scope: DepotScope, id: string): Promise<Row> {
  const row = await db.stockItem.findFirst({ where: { id, ...depotWhere(scope) }, select });
  if (!row) throw new AppError("NOT_FOUND", "Stock line not found");
  return row;
}

export async function listMovements(user: SessionUser, id: string): Promise<StockMovementDto[]> {
  await findItem(await getDepotScope(user), id);
  const rows = await db.stockMovement.findMany({
    where: { stockItemId: id },
    select: {
      id: true,
      type: true,
      qty: true,
      reason: true,
      reference: true,
      note: true,
      createdAt: true,
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    qty: r.qty,
    reason: r.reason,
    reference: r.reference,
    note: r.note,
    by: r.createdBy.name,
    at: r.createdAt.toISOString(),
  }));
}

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

const lockItem = (tx: Tx, id: string) =>
  tx.$queryRaw`SELECT id FROM "StockItem" WHERE id = ${id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;

/**
 * Goods received at a depot: adds to the batch line (created on first receipt) and records a
 * RECEIVE movement, in one transaction with the line locked.
 */
export async function receiveStock(
  actor: SessionUser,
  data: ReceiveData,
  meta: RequestMeta,
): Promise<StockItemDto> {
  const scope = await getDepotScope(actor);
  const [depot, product] = await Promise.all([
    depotInScope(scope, data.depotId)
      ? db.depot.findFirst({ where: { id: data.depotId, deletedAt: null }, select: { id: true } })
      : null,
    db.product.findFirst({ where: { id: data.productId, deletedAt: null }, select: { id: true } }),
  ]);
  if (!depot) throw new AppError("VALIDATION", "Choose a depot", { field: "depotId" });
  if (!product) throw new AppError("VALIDATION", "Choose a product", { field: "productId" });
  const key = {
    tenantId_depotId_productId_batchNo: {
      tenantId: actor.tenantId,
      depotId: data.depotId,
      productId: data.productId,
      batchNo: data.batchNo,
    },
  };
  const run = () =>
    db.$transaction(async (tx) => {
      const existing = await tx.stockItem.findUnique({ where: key, select: { id: true } });
      if (existing) await lockItem(tx, existing.id);
      const current = existing
        ? await tx.stockItem.findUniqueOrThrow({
            where: key,
            select: { id: true, qty: true, expiry: true },
          })
        : null;
      const check = checkReceive({
        qty: data.qty,
        expiry: data.expiry,
        today: today(),
        existing: current && { qty: current.qty, expiry: dateToDay(current.expiry) },
      });
      if (!check.ok) {
        throw new AppError("VALIDATION", "This stock cannot be received", {
          reason: check.reason,
          ...(current && { expiry: dateToDay(current.expiry) }),
        });
      }
      const item = current
        ? await tx.stockItem.update({
            where: { id: current.id },
            data: { qty: { increment: data.qty } },
            select: { id: true },
          })
        : await tx.stockItem.create({
            data: {
              depotId: data.depotId,
              productId: data.productId,
              batchNo: data.batchNo,
              expiry: dayToDate(data.expiry),
              qty: data.qty,
            },
            select: { id: true },
          });
      await tx.stockMovement.create({
        data: {
          stockItemId: item.id,
          type: "RECEIVE",
          qty: data.qty,
          reference: data.reference,
          note: data.note,
          createdById: actor.id,
        },
      });
      return item.id;
    });
  let id: string;
  try {
    id = await run();
  } catch (err) {
    // Two first receipts of a new batch at once: the loser retries and adds to the new line.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")
      id = await run();
    else throw err;
  }
  await audit(actor, meta, {
    entity: "StockItem",
    entityId: id,
    action: "stock.receive",
    after: { ...data },
  });
  return toDto(await db.stockItem.findFirstOrThrow({ where: { id }, select }));
}

/** Signed correction (damage, expiry write-off, count) with a reason; never below zero. */
export async function adjustStock(
  actor: SessionUser,
  id: string,
  data: AdjustData,
  meta: RequestMeta,
): Promise<StockItemDto> {
  const before = await findItem(await getDepotScope(actor), id);
  const qty = await db.$transaction(async (tx) => {
    await lockItem(tx, id);
    const { qty } = await tx.stockItem.findUniqueOrThrow({ where: { id }, select: { qty: true } });
    const check = checkAdjust(qty, data.delta);
    if (!check.ok) {
      throw new AppError("VALIDATION", "Stock cannot go below zero", { reason: check.reason, qty });
    }
    await tx.stockItem.update({ where: { id }, data: { qty: check.next } });
    await tx.stockMovement.create({
      data: {
        stockItemId: id,
        type: "ADJUST",
        qty: data.delta,
        reason: data.reason,
        note: data.note,
        createdById: actor.id,
      },
    });
    return { from: qty, to: check.next };
  });
  await audit(actor, meta, {
    entity: "StockItem",
    entityId: id,
    action: "stock.adjust",
    before: { qty: qty.from },
    after: {
      qty: qty.to,
      delta: data.delta,
      reason: data.reason,
      note: data.note,
      batchNo: before.batchNo,
    },
  });
  return toDto(await db.stockItem.findFirstOrThrow({ where: { id }, select }));
}

/** Depots in scope and active products, for filters and the receive form. */
export async function getInventoryOptions(user: SessionUser): Promise<InventoryOptions> {
  const scope = await getDepotScope(user);
  const [depots, products] = await Promise.all([
    db.depot.findMany({
      where: { deletedAt: null, ...(!scope.all && { id: { in: scope.depotIds } }) },
      select: ref.select,
      orderBy: { code: "asc" },
    }),
    db.product.findMany({
      where: { deletedAt: null },
      select: ref.select,
      orderBy: { name: "asc" },
    }),
  ]);
  return { depots, products };
}
