import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayToDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { fromPaisa, orderTotal, lineTotal, toPaisa } from "@/modules/orders/rules";
import { newRef } from "@/modules/orders/service";
import { at, between, isWorkday, monthOf, recentDays } from "./context";
import type { DemoContext, DemoTerritory } from "./context";

type Status = Prisma.OrderCreateManyInput["status"];
type Lot = { id: string; productId: string; left: number };
type Rows = {
  orders: Prisma.OrderCreateManyInput[];
  items: Prisma.OrderItemCreateManyInput[];
  events: Prisma.OrderEventCreateManyInput[];
  allocations: Prisma.OrderAllocationCreateManyInput[];
  movements: Prisma.StockMovementCreateManyInput[];
  payments: Prisma.PaymentCreateManyInput[];
};

const OPENING_UNITS = 400_000;
const LIMIT = "150000.00";

/** One main batch per product and depot, plus a nearly empty one and one about to expire. */
async function seedStock(ctx: DemoContext, rows: Rows): Promise<Lot[][]> {
  const openedOn = at(addDays(ctx.today, -(ctx.months * 31 + 5)), 9);
  const items: Prisma.StockItemCreateManyInput[] = [];
  const lots = ctx.depots.map((depot) => {
    const add = (productId: string, batchNo: string, expiryDays: number, qty: number): Lot => {
      const id = randomUUID();
      const expiry = dayToDate(addDays(ctx.today, expiryDays));
      items.push({ id, depotId: depot.id, productId, batchNo, expiry, qty });
      rows.movements.push({
        stockItemId: id,
        type: "RECEIVE",
        qty,
        reference: "OPENING",
        createdById: depot.managerId,
        createdAt: openedOn,
      });
      return { id, productId, left: qty };
    };
    const main = ctx.products.map((p) => add(p.id, `${p.code}-A1`, 500, OPENING_UNITS));
    add(ctx.products[5].id, `${ctx.products[5].code}-L1`, 30, 240);
    return main;
  });
  await db.stockItem.createMany({ data: items });
  return lots;
}

/** The steps an order went through to reach `status`, an hour or a day apart. */
function stepsTo(status: Status, orderedAt: Date, mpoId: string, depotManagerId: string) {
  const after = (hours: number) => new Date(orderedAt.getTime() + hours * 3_600_000);
  const placed = { status: "PENDING" as const, actorId: mpoId, createdAt: orderedAt };
  const step = (s: "CONFIRMED" | "DISPATCHED" | "DELIVERED" | "REJECTED", hours: number) => ({
    status: s,
    actorId: depotManagerId,
    createdAt: after(hours),
  });
  if (status === "PENDING") return [placed];
  if (status === "CREDIT_HOLD") return [{ ...placed, status: "CREDIT_HOLD" as const }];
  if (status === "REJECTED") return [placed, { ...step("REJECTED", 2), note: "Wrong quantity" }];
  const all = [placed, step("CONFIRMED", 1), step("DISPATCHED", 3), step("DELIVERED", 24)];
  return all.slice(0, status === "CONFIRMED" ? 2 : status === "DISPATCHED" ? 3 : 4);
}

/** Adds one order; returns its total in paisa. */
function addOrder(
  ctx: DemoContext,
  rows: Rows,
  lots: Lot[][],
  input: {
    t: DemoTerritory;
    pharmacyId: string;
    orderedAt: Date;
    status: Status;
    duePaisa: number;
    creditLimit: string;
  },
): number {
  const { t, status, orderedAt } = input;
  const depot = ctx.depots[t.depotIndex];
  const first = between(ctx, 0, ctx.products.length - 1);
  const lines = [0, 2, 5].map((offset) => {
    const product = ctx.products[(first + offset) % ctx.products.length];
    return { ...product, productId: product.id, qty: between(ctx, 4, 24) * 10 };
  });
  const orderId = randomUUID();
  const orderNo = newRef(orderedAt);
  const total = orderTotal(lines);
  const shipped = status === "DISPATCHED" || status === "DELIVERED";
  const steps = stepsTo(status, orderedAt, t.mpoId, depot.managerId);
  rows.orders.push({
    id: orderId,
    orderNo,
    clientUuid: randomUUID(),
    pharmacyId: input.pharmacyId,
    mpoId: t.mpoId,
    depotId: depot.id,
    distributorId: shipped ? depot.distributorId : null,
    territoryId: t.id,
    status,
    total,
    creditLimit: input.creditLimit,
    dueAmount: fromPaisa(input.duePaisa),
    receivedBy: status === "DELIVERED" ? "Shop counter" : null,
    orderedAt,
  });
  rows.events.push(...steps.map((s) => ({ orderId, ...s })));
  for (const l of lines) {
    const orderItemId = randomUUID();
    rows.items.push({
      id: orderItemId,
      orderId,
      productId: l.productId,
      qty: l.qty,
      unitPrice: l.price,
      lineTotal: lineTotal(l),
    });
    if (!shipped) continue;
    const lot = lots[t.depotIndex].find((x) => x.productId === l.productId)!;
    lot.left -= l.qty;
    rows.allocations.push({ orderId, orderItemId, stockItemId: lot.id, qty: l.qty });
    rows.movements.push({
      stockItemId: lot.id,
      type: "DISPATCH",
      qty: -l.qty,
      reference: orderNo,
      createdById: depot.managerId,
      createdAt: steps[2].createdAt,
    });
  }
  return toPaisa(total);
}

/** Two orders a month per pharmacy, most of them paid, and a few still on their way. */
async function seedOrders(ctx: DemoContext, rows: Rows, lots: Lot[][]): Promise<void> {
  const accounts = ctx.users.find((u) => u.role === "ACCOUNTS_HR")!;
  const days = recentDays(ctx, ctx.months * 30).filter(isWorkday);
  const OPEN: Status[] = ["PENDING", "CONFIRMED", "DISPATCHED", "REJECTED", "PENDING"];
  for (const t of ctx.territories)
    for (const [i, pharmacy] of t.pharmacies.entries()) {
      let due = 0;
      for (let d = i * 2 + 1; d < days.length - 4; d += 13) {
        const orderedAt = at(days[d], between(ctx, 11, 18), between(ctx, 0, 59));
        const base = { t, pharmacyId: pharmacy.id, duePaisa: due, creditLimit: LIMIT };
        const total = addOrder(ctx, rows, lots, { ...base, orderedAt, status: "DELIVERED" });
        due += total;
        // Paid in round hundreds about ten days later; the newest deliveries are still owed.
        const paidOn = addDays(days[d], 10);
        const amount = Math.floor((total * 0.9) / 10_000) * 10_000;
        if (paidOn >= ctx.today || amount === 0) continue;
        due -= amount;
        rows.payments.push({
          pharmacyId: pharmacy.id,
          amount: fromPaisa(amount),
          method: i % 2 ? "CASH" : "BANK",
          reference: i % 2 ? null : `TRX-${between(ctx, 10_000, 99_999)}`,
          receivedOn: dayToDate(paidOn),
          createdById: accounts.id,
          createdAt: at(paidOn, 15),
        });
      }
      // The last pharmacy of each territory is over its small limit, so its order waits.
      const last = i === t.pharmacies.length - 1;
      const creditLimit = last ? "1000.00" : LIMIT;
      addOrder(ctx, rows, lots, {
        t,
        pharmacyId: pharmacy.id,
        orderedAt: new Date(ctx.now.getTime() - (i + 4) * 3_600_000),
        status: last ? "CREDIT_HOLD" : OPEN[i],
        duePaisa: due,
        creditLimit,
      });
      await db.pharmacy.update({
        where: { id: pharmacy.id },
        data: { dueAmount: fromPaisa(due), creditLimit },
      });
    }
}

/** Distributor invoices per month (primary sales), a little above what the pharmacies bought. */
async function seedPrimarySales(ctx: DemoContext, rows: Rows): Promise<void> {
  const accounts = ctx.users.find((u) => u.role === "ACCOUNTS_HR")!;
  const sales: Prisma.SalesImportCreateManyInput[] = [];
  for (const t of ctx.territories)
    for (let m = -ctx.months; m <= 0; m++) {
      const month = monthOf(ctx, m);
      const day = `${month}-05`;
      if (day > ctx.today) continue;
      for (const p of ctx.products.slice(0, 5)) {
        const qty = between(ctx, 30, 60) * 10;
        sales.push({
          invoiceNo: `INV-${month.replace("-", "")}-${t.code}`,
          invoiceDate: dayToDate(day),
          distributorId: ctx.depots[t.depotIndex].distributorId,
          territoryId: t.id,
          productId: p.id,
          qty,
          value: lineTotal({ price: p.price, qty }),
          createdById: accounts.id,
        });
      }
    }
  await db.salesImport.createMany({ data: sales });
  await db.payment.createMany({ data: rows.payments });
}

export async function seedTrade(ctx: DemoContext): Promise<void> {
  const rows: Rows = {
    orders: [],
    items: [],
    events: [],
    allocations: [],
    movements: [],
    payments: [],
  };
  const lots = await seedStock(ctx, rows);
  await seedOrders(ctx, rows, lots);
  await db.order.createMany({ data: rows.orders });
  await db.orderItem.createMany({ data: rows.items });
  await db.orderEvent.createMany({ data: rows.events });
  await db.orderAllocation.createMany({ data: rows.allocations });
  await db.stockMovement.createMany({ data: rows.movements });
  for (const lot of lots.flat())
    await db.stockItem.update({ where: { id: lot.id }, data: { qty: lot.left } });
  await seedPrimarySales(ctx, rows);
}
