/**
 * Depot side of an order: approve (credit check) or reject, dispatch (stock allocated earliest
 * expiry first and deducted), delivery confirmation. Each step is one transaction that locks the
 * rows it decides on, re-checks the status inside the lock, and appends an OrderEvent (the
 * timeline). Rules: ./rules.ts.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dhakaDate } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import { depotInScope, getDepotScope } from "@/modules/depots/scope";
import { notify } from "@/modules/notifications/notify";
import { distributorUserIds } from "@/modules/portal/scope";
import { depotStaff } from "@/modules/notifications/recipients";
import { allocateFefo, canDo, checkApproval, fromPaisa, toPaisa, type OrderAction } from "./rules";
import type {
  DispatchPreview,
  OrderDetailDto,
  OrderStatus,
  approveSchema,
  deliverSchema,
  dispatchSchema,
  rejectSchema,
} from "./schema";
import { select, toDto, visibleWhere } from "./service";
import type { z } from "zod";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
const today = () => dhakaDate(new Date());
const OPEN_APPROVED = ["CONFIRMED", "DISPATCHED"] as const;

const actionSelect = {
  id: true,
  orderNo: true,
  status: true,
  depotId: true,
  distributorId: true,
  pharmacyId: true,
  mpoId: true,
  total: true,
  pharmacy: { select: { name: true } },
} satisfies Prisma.OrderSelect;
type ActionOrder = Prisma.OrderGetPayload<{ select: typeof actionSelect }>;

/** The order if the user may see it; dispatch and delivery also need the order's depot in scope. */
async function findForAction(user: SessionUser, id: string, action: OrderAction) {
  const order = await db.order.findFirst({
    where: { AND: [{ id }, await visibleWhere(user)] },
    select: actionSelect,
  });
  if (!order) throw new AppError("NOT_FOUND", "Order not found");
  if (action === "dispatch" || action === "deliver") {
    if (!depotInScope(await getDepotScope(user), order.depotId)) {
      throw new AppError("FORBIDDEN", "Only the order's depot can do this", {
        reason: "not_your_depot",
      });
    }
  }
  return order;
}

/** Tells the MPO who took the order, and the depot when it has to act next or did not do it. */
function tell(
  user: SessionUser,
  order: ActionOrder,
  type: "order.approved" | "order.rejected" | "order.dispatched" | "order.delivered",
) {
  return notify({
    type,
    to: async () => [
      order.mpoId,
      ...(type === "order.approved" || (type === "order.delivered" && order.distributorId)
        ? await depotStaff(order.depotId)
        : []),
    ],
    params: { orderNo: order.orderNo, pharmacy: order.pharmacy.name },
    actorId: user.id,
  });
}

/**
 * Locks the pharmacy, then the order (always in this order, so steps on the same pharmacy never
 * deadlock), and checks the order may take `action` now.
 */
async function lockFor(tx: Tx, order: { id: string; pharmacyId: string }, action: OrderAction) {
  await tx.$queryRaw`SELECT id FROM "Pharmacy" WHERE id = ${order.pharmacyId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  const { status } = await tx.order.findFirstOrThrow({
    where: { id: order.id },
    select: { status: true },
  });
  if (!canDo(action, status)) {
    throw new AppError("CONFLICT", "The order is no longer in a state for this", {
      reason: "wrong_status",
      status,
    });
  }
  return status as OrderStatus;
}

async function openApprovedTotal(tx: Tx | Db, pharmacyId: string, exceptId: string) {
  const sum = await tx.order.aggregate({
    where: { pharmacyId, status: { in: [...OPEN_APPROVED] }, id: { not: exceptId } },
    _sum: { total: true },
  });
  return (sum._sum.total ?? new Prisma.Decimal(0)).toFixed(2);
}

async function step(
  tx: Tx,
  orderId: string,
  status: OrderStatus,
  actor: SessionUser,
  note: string | null,
  data: Prisma.OrderUpdateInput = {},
) {
  await tx.order.update({ where: { id: orderId }, data: { ...data, status } });
  await tx.orderEvent.create({ data: { orderId, status, actorId: actor.id, note } });
}

/**
 * PENDING / CREDIT_HOLD → CONFIRMED. Credit is checked again with today's due plus orders already
 * approved; over the limit needs `overrideCredit` and pharmacy:credit.
 */
export async function approveOrder(
  user: SessionUser,
  id: string,
  data: z.output<typeof approveSchema>,
  meta: RequestMeta,
): Promise<OrderDetailDto> {
  const order = await findForAction(user, id, "approve");
  const result = await db.$transaction(async (tx) => {
    const from = await lockFor(tx, order, "approve");
    const pharmacy = await tx.pharmacy.findFirstOrThrow({
      where: { id: order.pharmacyId },
      select: { creditLimit: true, dueAmount: true },
    });
    const openApproved = await openApprovedTotal(tx, order.pharmacyId, order.id);
    const check = checkApproval({
      creditLimit: pharmacy.creditLimit.toFixed(2),
      due: pharmacy.dueAmount.toFixed(2),
      openApproved,
      total: order.total.toFixed(2),
      canOverride: data.overrideCredit && can(user, PERMS.pharmacy.credit),
    });
    if (!check.ok) {
      throw new AppError("VALIDATION", "The order goes over the pharmacy's credit limit", {
        reason: check.reason,
        available: check.available,
        canOverride: can(user, PERMS.pharmacy.credit),
      });
    }
    await step(tx, order.id, "CONFIRMED", user, data.note);
    return { from, overLimit: check.overLimit, openApproved };
  });
  await audit(user, meta, {
    entity: "Order",
    entityId: order.id,
    action: "order.approve",
    before: { status: result.from },
    after: { status: "CONFIRMED", creditOverride: result.overLimit, note: data.note },
  });
  await tell(user, order, "order.approved");
  return getOrder(user, order.id);
}

/** PENDING / CREDIT_HOLD / CONFIRMED → REJECTED, with a reason. No stock has moved yet. */
export async function rejectOrder(
  user: SessionUser,
  id: string,
  data: z.output<typeof rejectSchema>,
  meta: RequestMeta,
): Promise<OrderDetailDto> {
  const order = await findForAction(user, id, "reject");
  const from = await db.$transaction(async (tx) => {
    const status = await lockFor(tx, order, "reject");
    await step(tx, order.id, "REJECTED", user, data.reason);
    return status;
  });
  await audit(user, meta, {
    entity: "Order",
    entityId: order.id,
    action: "order.reject",
    before: { status: from },
    after: { status: "REJECTED", reason: data.reason },
  });
  await tell(user, order, "order.rejected");
  return getOrder(user, order.id);
}

type Line = { id: string; productId: string; qty: number; product: { name: string } };
type Lot = { id: string; productId: string; batchNo: string; expiry: Date; qty: number };

function plan(lines: Line[], lots: Lot[]) {
  const allocation = allocateFefo(
    lines.map((l) => ({ orderItemId: l.id, productId: l.productId, qty: l.qty })),
    lots.map((s) => ({
      id: s.id,
      productId: s.productId,
      expiry: dateToDay(s.expiry),
      qty: s.qty,
    })),
    today(),
  );
  const lotById = new Map(lots.map((s) => [s.id, s]));
  const name = new Map(lines.map((l) => [l.productId, l.product.name]));
  return { allocation, lotById, name };
}

const lineSelect = { id: true, productId: true, qty: true, product: { select: { name: true } } };
const lotSelect = { id: true, productId: true, batchNo: true, expiry: true, qty: true };

/** What dispatch would take now (read-only; another dispatch may change it before you act). */
export async function previewDispatch(user: SessionUser, id: string): Promise<DispatchPreview> {
  const order = await findForAction(user, id, "dispatch");
  const lines = await db.orderItem.findMany({ where: { orderId: order.id }, select: lineSelect });
  const lots = await db.stockItem.findMany({
    where: { depotId: order.depotId, productId: { in: lines.map((l) => l.productId) } },
    select: lotSelect,
  });
  const distributors = await db.distributor.findMany({
    where: { depotId: order.depotId, status: "ACTIVE", deletedAt: null },
    select: { id: true, code: true, name: true },
    orderBy: { name: "asc" },
  });
  const { allocation, lotById, name } = plan(lines, lots);
  if (!allocation.ok) {
    return {
      ok: false,
      distributors,
      picks: [],
      short: allocation.short.map((s) => ({ ...s, productName: name.get(s.productId) ?? "" })),
    };
  }
  return {
    ok: true,
    distributors,
    short: [],
    picks: allocation.picks.map((p) => {
      const lot = lotById.get(p.stockItemId)!;
      return {
        productId: lot.productId,
        productName: name.get(lot.productId) ?? "",
        batchNo: lot.batchNo,
        expiry: dateToDay(lot.expiry),
        qty: p.qty,
      };
    }),
  };
}

/**
 * CONFIRMED → DISPATCHED, in one transaction: lock the order and the depot's stock lines for its
 * products, allocate earliest expiry first, deduct each batch, write DISPATCH stock movements and
 * the allocation rows. Short of stock on any line → nothing changes. With `distributorId` the
 * goods are handed to that distributor, who then sees the order in their portal.
 */
export async function dispatchOrder(
  user: SessionUser,
  id: string,
  data: z.output<typeof dispatchSchema>,
  meta: RequestMeta,
): Promise<OrderDetailDto> {
  const order = await findForAction(user, id, "dispatch");
  if (data.distributorId) {
    const distributor = await db.distributor.findFirst({
      where: {
        id: data.distributorId,
        depotId: order.depotId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!distributor) {
      throw new AppError("VALIDATION", "This distributor does not work with the depot", {
        reason: "bad_distributor",
      });
    }
  }
  const tenantId = getTenantId();
  const picks = await db.$transaction(async (tx) => {
    await lockFor(tx, order, "dispatch");
    const lines = await tx.orderItem.findMany({ where: { orderId: order.id }, select: lineSelect });
    const productIds = lines.map((l) => l.productId);
    // Lock every batch line these products have at the depot, in id order (no deadlocks).
    await tx.$queryRaw`
      SELECT id FROM "StockItem"
      WHERE "tenantId" = ${tenantId} AND "depotId" = ${order.depotId}
        AND "productId" IN (${Prisma.join(productIds)})
      ORDER BY id FOR UPDATE`;
    const lots = await tx.stockItem.findMany({
      where: { depotId: order.depotId, productId: { in: productIds } },
      select: lotSelect,
    });
    const { allocation, lotById, name } = plan(lines, lots);
    if (!allocation.ok) {
      throw new AppError("VALIDATION", "Not enough usable stock at the depot", {
        reason: "insufficient_stock",
        short: allocation.short.map((s) => ({ ...s, productName: name.get(s.productId) })),
      });
    }
    for (const p of allocation.picks) {
      const lot = lotById.get(p.stockItemId)!;
      await tx.stockItem.update({ where: { id: lot.id }, data: { qty: { decrement: p.qty } } });
      await tx.stockMovement.create({
        data: {
          stockItemId: lot.id,
          type: "DISPATCH",
          qty: -p.qty,
          reference: order.orderNo,
          note: data.note,
          createdById: user.id,
        },
      });
    }
    await tx.orderAllocation.createMany({
      data: allocation.picks.map((p) => ({
        orderId: order.id,
        orderItemId: p.orderItemId,
        stockItemId: p.stockItemId,
        qty: p.qty,
      })),
    });
    await step(
      tx,
      order.id,
      "DISPATCHED",
      user,
      data.note,
      data.distributorId ? { distributor: { connect: { id: data.distributorId } } } : {},
    );
    return allocation.picks.map((p) => ({
      stockItemId: p.stockItemId,
      batchNo: lotById.get(p.stockItemId)!.batchNo,
      qty: p.qty,
    }));
  });
  await audit(user, meta, {
    entity: "Order",
    entityId: order.id,
    action: "order.dispatch",
    before: { status: "CONFIRMED" },
    after: { status: "DISPATCHED", picks, note: data.note, distributorId: data.distributorId },
  });
  const { distributorId } = data;
  if (distributorId) {
    await notify({
      type: "delivery.assigned",
      to: () => distributorUserIds(distributorId),
      params: { orderNo: order.orderNo, pharmacy: order.pharmacy.name },
      actorId: user.id,
    });
  }
  await tell(user, order, "order.dispatched");
  return getOrder(user, order.id);
}

/** DISPATCHED → DELIVERED: the pharmacy received the goods; its due grows by the order total. */
export async function deliverOrder(
  user: SessionUser,
  id: string,
  data: z.output<typeof deliverSchema>,
  meta: RequestMeta,
): Promise<OrderDetailDto> {
  const order = await findForAction(user, id, "deliver");
  await completeDelivery(user, order.id, data, meta);
  return getOrder(user, order.id);
}

/**
 * The delivery step itself. The caller has checked that the user may deliver this order: depot
 * staff above, the distributor it was handed to in src/modules/portal.
 */
export async function completeDelivery(
  user: SessionUser,
  orderId: string,
  data: z.output<typeof deliverSchema>,
  meta: RequestMeta,
): Promise<void> {
  const order = await db.order.findFirstOrThrow({ where: { id: orderId }, select: actionSelect });
  const due = await db.$transaction(async (tx) => {
    await lockFor(tx, order, "deliver");
    const before = await tx.pharmacy.findFirstOrThrow({
      where: { id: order.pharmacyId },
      select: { dueAmount: true },
    });
    const after = fromPaisa(toPaisa(before.dueAmount.toFixed(2)) + toPaisa(order.total.toFixed(2)));
    await tx.pharmacy.update({
      where: { id: order.pharmacyId },
      data: { dueAmount: new Prisma.Decimal(after) },
    });
    await step(tx, order.id, "DELIVERED", user, data.note, { receivedBy: data.receivedBy });
    return { before: before.dueAmount.toFixed(2), after };
  });
  await audit(user, meta, {
    entity: "Order",
    entityId: order.id,
    action: "order.deliver",
    before: { status: "DISPATCHED", pharmacyDue: due.before },
    after: { status: "DELIVERED", pharmacyDue: due.after, receivedBy: data.receivedBy },
  });
  await tell(user, order, "order.delivered");
}

/** One order with its timeline, shipped batches and today's credit figures. */
export async function getOrder(user: SessionUser, id: string): Promise<OrderDetailDto> {
  const row = await db.order.findFirst({
    where: { AND: [{ id }, await visibleWhere(user)] },
    select: {
      ...select,
      events: {
        select: { status: true, note: true, createdAt: true, actor: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
      allocations: {
        select: {
          qty: true,
          stockItem: {
            select: {
              productId: true,
              batchNo: true,
              expiry: true,
              product: { select: { name: true } },
            },
          },
        },
      },
      pharmacy: {
        select: { id: true, name: true, address: true, creditLimit: true, dueAmount: true },
      },
    },
  });
  if (!row) throw new AppError("NOT_FOUND", "Order not found");
  const openApproved = await openApprovedTotal(db, row.pharmacy.id, row.id);
  const { creditLimit, dueAmount, ...pharmacy } = row.pharmacy;
  const available = fromPaisa(
    toPaisa(creditLimit.toFixed(2)) - toPaisa(dueAmount.toFixed(2)) - toPaisa(openApproved),
  );
  return {
    ...toDto({ ...row, pharmacy }),
    events: row.events.map((e) => ({
      status: e.status as OrderStatus,
      at: e.createdAt.toISOString(),
      actor: e.actor.name,
      note: e.note,
    })),
    allocations: row.allocations
      .map((a) => ({
        productId: a.stockItem.productId,
        productName: a.stockItem.product.name,
        batchNo: a.stockItem.batchNo,
        expiry: dateToDay(a.stockItem.expiry),
        qty: a.qty,
      }))
      .sort(
        (a, b) => a.productName.localeCompare(b.productName) || a.expiry.localeCompare(b.expiry),
      ),
    credit: {
      creditLimit: creditLimit.toFixed(2),
      dueAmount: dueAmount.toFixed(2),
      openApproved,
      available,
    },
  };
}
