/**
 * Pharmacy dues: payments (lower the due), outstanding list, statement. The due itself moves only
 * here (payment), at order delivery (+) and at return approval (−); see ./rules.ts.
 * Visible pharmacies: the user's territory scope, plus the territories their depot serves.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { addDays, dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { getDepotScope } from "@/modules/depots/scope";
import { fromPaisa, toPaisa } from "@/modules/orders/rules";
import { territoriesServedBy } from "@/modules/orders/service";
import { addDue, statement, type Entry } from "./rules";
import {
  PAYMENT_BACKDATE_DAYS,
  type OutstandingQuery,
  type OutstandingRow,
  type PaymentData,
  type PaymentDto,
  type PaymentMethod,
  type StatementDto,
} from "./schema";

async function pharmacyWhere(user: SessionUser): Promise<Prisma.PharmacyWhereInput> {
  const [territories, depots] = await Promise.all([getTerritoryScope(user), getDepotScope(user)]);
  if (territories.all || depots.all) return { deletedAt: null };
  const served = await territoriesServedBy(depots.depotIds);
  return { deletedAt: null, territoryId: { in: [...territories.territoryIds, ...served] } };
}

const rowSelect = {
  id: true,
  name: true,
  address: true,
  status: true,
  creditLimit: true,
  dueAmount: true,
  territory: { select: { code: true, name: true } },
} satisfies Prisma.PharmacySelect;
type PharmacyRow = Prisma.PharmacyGetPayload<{ select: typeof rowSelect }>;

async function toRows(rows: PharmacyRow[]): Promise<OutstandingRow[]> {
  const ids = rows.map((r) => r.id);
  const [open, payments] = await Promise.all([
    db.order.groupBy({
      by: ["pharmacyId"],
      where: { pharmacyId: { in: ids }, status: { in: ["CONFIRMED", "DISPATCHED"] } },
      _sum: { total: true },
    }),
    db.payment.findMany({
      where: { pharmacyId: { in: ids } },
      select: { pharmacyId: true, amount: true, receivedOn: true },
      orderBy: [{ receivedOn: "desc" }, { createdAt: "desc" }],
      distinct: ["pharmacyId"],
    }),
  ]);
  const openBy = new Map(open.map((o) => [o.pharmacyId, o._sum.total?.toFixed(2) ?? "0.00"]));
  const lastBy = new Map(payments.map((p) => [p.pharmacyId, p]));
  return rows.map((r) => {
    const openOrders = openBy.get(r.id) ?? "0.00";
    const available =
      toPaisa(r.creditLimit.toFixed(2)) - toPaisa(r.dueAmount.toFixed(2)) - toPaisa(openOrders);
    const last = lastBy.get(r.id);
    return {
      id: r.id,
      name: r.name,
      address: r.address,
      territory: r.territory,
      status: r.status,
      creditLimit: r.creditLimit.toFixed(2),
      dueAmount: r.dueAmount.toFixed(2),
      openOrders,
      available: fromPaisa(available),
      overLimit: r.dueAmount.greaterThan(r.creditLimit),
      lastPayment: last ? { amount: last.amount.toFixed(2), on: dateToDay(last.receivedOn) } : null,
    };
  });
}

/** Pharmacies with their due, largest first. */
export async function listOutstanding(
  user: SessionUser,
  q: OutstandingQuery,
): Promise<{ items: OutstandingRow[]; total: number; totalDue: string }> {
  const base = await pharmacyWhere(user);
  const where: Prisma.PharmacyWhereInput = {
    ...base,
    ...(q.filter === "due" && { dueAmount: { gt: 0 } }),
    ...(q.q && { name: { contains: q.q, mode: "insensitive" } }),
  };
  if (q.filter === "over") {
    // Prisma cannot compare two columns: find the ids in SQL, within the visible set.
    const visible = await db.pharmacy.findMany({ where, select: { id: true } });
    const ids = visible.map((v) => v.id);
    const over = ids.length
      ? await db.$queryRaw<{ id: string }[]>`
          SELECT id FROM "Pharmacy" WHERE "tenantId" = ${getTenantId()} AND id IN (${Prisma.join(ids)}) AND "dueAmount" > "creditLimit"`
      : [];
    where.id = { in: over.map((o) => o.id) };
  }
  const [rows, total, sum] = await Promise.all([
    db.pharmacy.findMany({
      where,
      select: rowSelect,
      orderBy: [{ dueAmount: "desc" }, { name: "asc" }],
      ...skipTake(q),
    }),
    db.pharmacy.count({ where }),
    db.pharmacy.aggregate({ where, _sum: { dueAmount: true } }),
  ]);
  return {
    items: await toRows(rows),
    total,
    totalDue: (sum._sum.dueAmount ?? new Prisma.Decimal(0)).toFixed(2),
  };
}

async function visiblePharmacy(user: SessionUser, id: string): Promise<PharmacyRow> {
  const row = await db.pharmacy.findFirst({
    where: { AND: [{ id }, await pharmacyWhere(user)] },
    select: rowSelect,
  });
  if (!row) throw new AppError("NOT_FOUND", "Pharmacy not found");
  return row;
}

const STATEMENT_ROWS = 200;

/** Deliveries, payments and return credits, newest first, with the due after each. */
export async function getStatement(user: SessionUser, pharmacyId: string): Promise<StatementDto> {
  const pharmacy = await visiblePharmacy(user, pharmacyId);
  const [delivered, payments, returns] = await Promise.all([
    db.orderEvent.findMany({
      where: { status: "DELIVERED", order: { pharmacyId } },
      select: { id: true, createdAt: true, order: { select: { orderNo: true, total: true } } },
      orderBy: { createdAt: "desc" },
      take: STATEMENT_ROWS,
    }),
    db.payment.findMany({
      where: { pharmacyId },
      select: { id: true, createdAt: true, amount: true, method: true, reference: true },
      orderBy: { createdAt: "desc" },
      take: STATEMENT_ROWS,
    }),
    db.returnClaim.findMany({
      where: { pharmacyId, status: "APPROVED" },
      select: { id: true, decidedAt: true, amount: true, claimNo: true },
      orderBy: { decidedAt: "desc" },
      take: STATEMENT_ROWS,
    }),
  ]);
  // Entries in the order they changed the due (payments by entry time, not the receipt day).
  const entries: Entry[] = [
    ...delivered.map((e) => ({
      id: e.id,
      kind: "DELIVERY" as const,
      at: e.createdAt.toISOString(),
      amount: e.order.total.toFixed(2),
      ref: e.order.orderNo,
    })),
    ...payments.map((p) => ({
      id: p.id,
      kind: "PAYMENT" as const,
      at: p.createdAt.toISOString(),
      amount: p.amount.toFixed(2),
      ref: [p.method, p.reference].filter(Boolean).join(" · "),
    })),
    ...returns.map((r) => ({
      id: r.id,
      kind: "RETURN" as const,
      at: (r.decidedAt ?? new Date(0)).toISOString(),
      amount: r.amount.toFixed(2),
      ref: r.claimNo,
    })),
  ];
  const [row] = await toRows([pharmacy]);
  return {
    pharmacy: row,
    entries: statement(row.dueAmount, entries).slice(0, STATEMENT_ROWS),
  };
}

/** Money received: lowers the due (it may go below zero: an advance). Locks the pharmacy row. */
export async function recordPayment(
  user: SessionUser,
  data: PaymentData,
  meta: RequestMeta,
): Promise<PaymentDto> {
  await visiblePharmacy(user, data.pharmacyId);
  const today = dhakaDate(new Date());
  if (data.receivedOn > today || data.receivedOn < addDays(today, -PAYMENT_BACKDATE_DAYS)) {
    throw new AppError("VALIDATION", "Payment date out of range", { reason: "bad_payment_date" });
  }
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Pharmacy" WHERE id = ${data.pharmacyId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const { dueAmount } = await tx.pharmacy.findFirstOrThrow({
      where: { id: data.pharmacyId },
      select: { dueAmount: true },
    });
    const before = dueAmount.toFixed(2);
    const after = addDue(before, -toPaisa(data.amount));
    const payment = await tx.payment.create({
      data: {
        pharmacyId: data.pharmacyId,
        amount: new Prisma.Decimal(data.amount),
        method: data.method,
        reference: data.reference,
        note: data.note,
        receivedOn: dayToDate(data.receivedOn),
        createdById: user.id,
      },
      select: { id: true },
    });
    await tx.pharmacy.update({
      where: { id: data.pharmacyId },
      data: { dueAmount: new Prisma.Decimal(after) },
    });
    return { id: payment.id, before, after };
  });
  await audit(user, meta, {
    entity: "Payment",
    entityId: result.id,
    action: "payment.create",
    before: { pharmacyDue: result.before },
    after: { ...data, pharmacyDue: result.after },
  });
  return {
    id: result.id,
    pharmacyId: data.pharmacyId,
    amount: data.amount,
    method: data.method as PaymentMethod,
    reference: data.reference,
    receivedOn: data.receivedOn,
    dueAfter: result.after,
  };
}
