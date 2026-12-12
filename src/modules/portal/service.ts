/**
 * Distributor portal. Everything is limited to the distributor the signed-in user is linked to
 * (./scope.ts): the orders handed to them at dispatch, those goods, and the pharmacies they go to.
 */
import type { SessionUser } from "@/lib/api";
import type { RequestMeta } from "@/lib/audit";
import { dateToDay, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { Prisma } from "@/generated/prisma/client";
import { completeDelivery } from "@/modules/orders/processing";
import type { deliverSchema } from "@/modules/orders/schema";
import type { z } from "zod";
import {
  PORTAL_STATUSES,
  type PortalDueRow,
  type PortalDuesQuery,
  type PortalOrderDto,
  type PortalOrdersQuery,
  type PortalStatus,
  type PortalStockRow,
  type PortalSummary,
} from "./schema";
import { requireDistributor } from "./scope";

const zero = new Prisma.Decimal(0);
const monthStart = () => dhakaDayStart(`${dhakaDate(new Date()).slice(0, 7)}-01`);

/** Orders handed to this distributor. */
const handedTo = (distributorId: string) =>
  ({ distributorId, status: { in: [...PORTAL_STATUSES] } }) satisfies Prisma.OrderWhereInput;
const deliveredSince = (distributorId: string, from: Date) =>
  ({
    distributorId,
    status: "DELIVERED",
    events: { some: { status: "DELIVERED", createdAt: { gte: from } } },
  }) satisfies Prisma.OrderWhereInput;
/** Pharmacies they bring (or brought) goods to. */
const served = (distributorId: string) =>
  ({ orders: { some: handedTo(distributorId) } }) satisfies Prisma.PharmacyWhereInput;

export async function getPortalSummary(user: SessionUser): Promise<PortalSummary> {
  const d = await requireDistributor(user.id);
  const [open, delivered, due] = await Promise.all([
    db.order.aggregate({
      where: { distributorId: d.id, status: "DISPATCHED" },
      _count: { _all: true },
      _sum: { total: true },
    }),
    db.order.aggregate({
      where: deliveredSince(d.id, monthStart()),
      _count: { _all: true },
      _sum: { total: true },
    }),
    db.pharmacy.aggregate({
      where: { ...served(d.id), dueAmount: { gt: 0 } },
      _count: { _all: true },
      _sum: { dueAmount: true },
    }),
  ]);
  return {
    distributor: { id: d.id, code: d.code, name: d.name },
    depot: d.depot,
    toDeliver: { count: open._count._all, value: (open._sum.total ?? zero).toFixed(2) },
    deliveredThisMonth: {
      count: delivered._count._all,
      value: (delivered._sum.total ?? zero).toFixed(2),
    },
    due: { pharmacies: due._count._all, total: (due._sum.dueAmount ?? zero).toFixed(2) },
  };
}

const orderSelect = {
  id: true,
  orderNo: true,
  status: true,
  total: true,
  orderedAt: true,
  receivedBy: true,
  pharmacy: { select: { id: true, name: true, address: true, phone: true } },
  items: {
    select: {
      productId: true,
      qty: true,
      unitPrice: true,
      lineTotal: true,
      product: { select: { name: true } },
    },
    orderBy: { product: { name: "asc" } },
  },
  events: {
    where: { status: { in: [...PORTAL_STATUSES] } },
    select: { status: true, createdAt: true },
  },
} satisfies Prisma.OrderSelect;

function toDto(r: Prisma.OrderGetPayload<{ select: typeof orderSelect }>): PortalOrderDto {
  const at = (s: PortalStatus) =>
    r.events.find((e) => e.status === s)?.createdAt.toISOString() ?? null;
  return {
    id: r.id,
    orderNo: r.orderNo,
    status: r.status as PortalStatus,
    pharmacy: r.pharmacy,
    total: r.total.toFixed(2),
    orderedAt: r.orderedAt.toISOString(),
    dispatchedAt: at("DISPATCHED"),
    deliveredAt: at("DELIVERED"),
    receivedBy: r.receivedBy,
    items: r.items.map((i) => ({
      productId: i.productId,
      name: i.product.name,
      qty: i.qty,
      unitPrice: i.unitPrice.toFixed(2),
      lineTotal: i.lineTotal.toFixed(2),
    })),
  };
}

export async function listPortalOrders(
  user: SessionUser,
  q: PortalOrdersQuery,
): Promise<{ items: PortalOrderDto[]; total: number }> {
  const d = await requireDistributor(user.id);
  const where: Prisma.OrderWhereInput = {
    ...handedTo(d.id),
    ...(q.status && { status: q.status }),
    ...(q.q && {
      OR: [
        { orderNo: { contains: q.q, mode: "insensitive" } },
        { pharmacy: { name: { contains: q.q, mode: "insensitive" } } },
      ],
    }),
  };
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      select: orderSelect,
      // Still to deliver first (DISPATCHED sorts before DELIVERED in the enum), oldest on top.
      orderBy: [{ status: "asc" }, { orderedAt: q.status === "DELIVERED" ? "desc" : "asc" }],
      ...skipTake(q),
    }),
    db.order.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

/** The distributor handed the goods over: same transaction as the depot's delivery step. */
export async function confirmDelivery(
  user: SessionUser,
  id: string,
  data: z.output<typeof deliverSchema>,
  meta: RequestMeta,
): Promise<PortalOrderDto> {
  const d = await requireDistributor(user.id);
  const mine = { id, ...handedTo(d.id) };
  const order = await db.order.findFirst({ where: mine, select: { id: true } });
  if (!order) throw new AppError("NOT_FOUND", "Order not found");
  await completeDelivery(user, order.id, data, meta);
  return toDto(await db.order.findFirstOrThrow({ where: mine, select: orderSelect }));
}

/** Goods in the distributor's hands per batch, and what they delivered this month. */
export async function listPortalStock(user: SessionUser): Promise<PortalStockRow[]> {
  const d = await requireDistributor(user.id);
  const byBatch = (order: Prisma.OrderWhereInput) =>
    db.orderAllocation.groupBy({ by: ["stockItemId"], where: { order }, _sum: { qty: true } });
  const [open, delivered] = await Promise.all([
    byBatch({ distributorId: d.id, status: "DISPATCHED" }),
    byBatch(deliveredSince(d.id, monthStart())),
  ]);
  const inHand = new Map(open.map((r) => [r.stockItemId, r._sum.qty ?? 0]));
  const out = new Map(delivered.map((r) => [r.stockItemId, r._sum.qty ?? 0]));
  const items = await db.stockItem.findMany({
    where: { id: { in: [...new Set([...inHand.keys(), ...out.keys()])] } },
    select: {
      id: true,
      batchNo: true,
      expiry: true,
      product: { select: { code: true, name: true } },
    },
  });
  return items
    .map((i) => ({
      stockItemId: i.id,
      product: i.product,
      batchNo: i.batchNo,
      expiry: dateToDay(i.expiry),
      inHand: inHand.get(i.id) ?? 0,
      deliveredThisMonth: out.get(i.id) ?? 0,
    }))
    .sort(
      (a, b) => a.product.name.localeCompare(b.product.name) || a.expiry.localeCompare(b.expiry),
    );
}

/** Pharmacies they deliver to, with today's due, largest first. */
export async function listPortalDues(
  user: SessionUser,
  q: PortalDuesQuery,
): Promise<{ items: PortalDueRow[]; total: number; totalDue: string }> {
  const d = await requireDistributor(user.id);
  const where: Prisma.PharmacyWhereInput = {
    ...served(d.id),
    ...(q.filter === "due" && { dueAmount: { gt: 0 } }),
    ...(q.q && { name: { contains: q.q, mode: "insensitive" } }),
  };
  const [rows, total, sum] = await Promise.all([
    db.pharmacy.findMany({
      where,
      select: { id: true, name: true, address: true, phone: true, dueAmount: true },
      orderBy: [{ dueAmount: "desc" }, { name: "asc" }],
      ...skipTake(q),
    }),
    db.pharmacy.count({ where }),
    db.pharmacy.aggregate({ where, _sum: { dueAmount: true } }),
  ]);
  const delivered = await db.order.groupBy({
    by: ["pharmacyId"],
    where: {
      distributorId: d.id,
      status: "DELIVERED",
      pharmacyId: { in: rows.map((r) => r.id) },
    },
    _sum: { total: true },
  });
  const value = new Map(delivered.map((r) => [r.pharmacyId, r._sum.total ?? zero]));
  return {
    items: rows.map(({ dueAmount, ...p }) => ({
      ...p,
      due: dueAmount.toFixed(2),
      deliveredValue: (value.get(p.id) ?? zero).toFixed(2),
    })),
    total,
    totalDue: (sum._sum.dueAmount ?? zero).toFixed(2),
  };
}
