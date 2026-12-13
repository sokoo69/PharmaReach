/**
 * Return claims (damaged, expired or unsold goods back from a pharmacy). Filed by someone whose
 * territory scope covers the pharmacy; decided by the depot serving it. Approval, in one
 * transaction: credit the claim amount to the pharmacy's due, put GOOD lines back into the depot
 * batch (RETURN stock movement), write off the rest. Rules: ./rules.ts.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope, territoryWhere } from "@/modules/assignments/scope";
import { depotInScope, getDepotScope } from "@/modules/depots/scope";
import { addDue } from "@/modules/dues/rules";
import { toPaisa } from "@/modules/orders/rules";
import { depotForTerritory, newRef } from "@/modules/orders/service";
import { notify } from "@/modules/notifications/notify";
import { depotStaff } from "@/modules/notifications/recipients";
import { checkLine, claimAmount, lineAmount, overReturned, restocks } from "./rules";
import type {
  ReturnData,
  ReturnDto,
  ReturnListQuery,
  ReturnStatus,
  approveReturnSchema,
  rejectReturnSchema,
} from "./schema";
import type { ReturnCondition } from "./rules";
import type { z } from "zod";

const ref = { select: { id: true, code: true, name: true } } as const;
const select = {
  id: true,
  claimNo: true,
  status: true,
  amount: true,
  note: true,
  createdAt: true,
  decidedAt: true,
  decisionNote: true,
  pharmacy: { select: { id: true, name: true, address: true } },
  depot: ref,
  order: { select: { id: true, orderNo: true } },
  createdBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
  lines: {
    select: {
      productId: true,
      batchNo: true,
      expiry: true,
      qty: true,
      condition: true,
      unitPrice: true,
      lineTotal: true,
      product: ref,
    },
    orderBy: { product: { name: "asc" } },
  },
} satisfies Prisma.ReturnClaimSelect;
type Row = Prisma.ReturnClaimGetPayload<{ select: typeof select }>;

const toDto = (r: Row): ReturnDto => ({
  id: r.id,
  claimNo: r.claimNo,
  status: r.status as ReturnStatus,
  pharmacy: r.pharmacy,
  depot: r.depot,
  order: r.order,
  amount: r.amount.toFixed(2),
  note: r.note,
  createdBy: r.createdBy.name,
  createdAt: r.createdAt.toISOString(),
  decidedBy: r.decidedBy?.name ?? null,
  decidedAt: r.decidedAt?.toISOString() ?? null,
  decisionNote: r.decisionNote,
  lines: r.lines.map((l) => ({
    productId: l.productId,
    code: l.product.code,
    name: l.product.name,
    batchNo: l.batchNo,
    expiry: dateToDay(l.expiry),
    qty: l.qty,
    condition: l.condition as ReturnCondition,
    unitPrice: l.unitPrice.toFixed(2),
    lineTotal: l.lineTotal.toFixed(2),
  })),
});

/** Claims a user may see: pharmacies in their territory scope, or claims for their depot. */
async function visibleWhere(user: SessionUser): Promise<Prisma.ReturnClaimWhereInput> {
  const [territories, depots] = await Promise.all([getTerritoryScope(user), getDepotScope(user)]);
  if (territories.all || depots.all) return {};
  return {
    OR: [
      { pharmacy: { territoryId: { in: territories.territoryIds } } },
      { depotId: { in: depots.depotIds } },
    ],
  };
}

const invalid = (reason: string, extra: Record<string, unknown> = {}) =>
  new AppError("VALIDATION", "This return is not possible", { reason, ...extra });

/** Files a claim. Prices: the order's (when given), else today's product price. */
export async function createReturn(
  user: SessionUser,
  data: ReturnData,
  meta: RequestMeta,
): Promise<ReturnDto> {
  const scope = await getTerritoryScope(user);
  const pharmacy = await db.pharmacy.findFirst({
    where: { id: data.pharmacyId, deletedAt: null, ...territoryWhere(scope) },
    select: { id: true, territoryId: true },
  });
  if (!pharmacy) throw new AppError("NOT_FOUND", "Pharmacy not found", { reason: "not_found" });
  const today = dhakaDate(new Date());
  for (const line of data.lines) {
    const check = checkLine(line, today);
    if (!check.ok) throw invalid(check.reason, { productId: line.productId });
  }
  const products = await db.product.findMany({
    where: { id: { in: data.lines.map((l) => l.productId) } },
    select: { id: true, price: true },
  });
  const price = new Map(products.map((p) => [p.id, p.price.toFixed(2)]));
  if (data.lines.some((l) => !price.has(l.productId))) throw invalid("unknown_product");

  if (data.orderId) {
    const order = await db.order.findFirst({
      where: { id: data.orderId, pharmacyId: pharmacy.id },
      select: { status: true, items: { select: { productId: true, qty: true, unitPrice: true } } },
    });
    if (!order) throw invalid("order_not_found");
    if (order.status !== "DELIVERED") throw invalid("order_not_delivered");
    const claimed = await db.returnLine.groupBy({
      by: ["productId"],
      where: {
        claim: { orderId: data.orderId, status: { in: ["PENDING", "APPROVED"] } },
      },
      _sum: { qty: true },
    });
    const over = overReturned(
      new Map(order.items.map((i) => [i.productId, i.qty])),
      new Map(claimed.map((c) => [c.productId, c._sum.qty ?? 0])),
      data.lines,
    );
    if (over) throw invalid("over_returned", over);
    for (const i of order.items) price.set(i.productId, i.unitPrice.toFixed(2));
  }

  const depotId = await depotForTerritory(pharmacy.territoryId);
  if (!depotId) throw invalid("no_depot");
  const lines = data.lines.map((l) => {
    const unitPrice = price.get(l.productId)!;
    return { ...l, unitPrice, lineTotal: lineAmount(unitPrice, l.qty) };
  });
  const amount = claimAmount(lines);

  let id = "";
  for (let attempt = 0; !id; attempt++) {
    try {
      id = await db.$transaction(async (tx) => {
        const claim = await tx.returnClaim.create({
          data: {
            claimNo: newRef(new Date(), "R-"),
            pharmacyId: pharmacy.id,
            depotId,
            orderId: data.orderId,
            amount: new Prisma.Decimal(amount),
            note: data.note,
            createdById: user.id,
          },
          select: { id: true },
        });
        await tx.returnLine.createMany({
          data: lines.map((l) => ({
            claimId: claim.id,
            productId: l.productId,
            batchNo: l.batchNo,
            expiry: dayToDate(l.expiry),
            qty: l.qty,
            condition: l.condition,
            unitPrice: new Prisma.Decimal(l.unitPrice),
            lineTotal: new Prisma.Decimal(l.lineTotal),
          })),
        });
        return claim.id;
      });
    } catch (err) {
      const clash = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!clash || attempt >= 4) throw err;
    }
  }
  const dto = toDto(await db.returnClaim.findFirstOrThrow({ where: { id }, select }));
  await audit(user, meta, {
    entity: "ReturnClaim",
    entityId: id,
    action: "return.create",
    after: { claimNo: dto.claimNo, pharmacyId: pharmacy.id, depotId, amount, lines: data.lines },
  });
  await notify({
    type: "return.created",
    to: () => depotStaff(depotId),
    params: { claimNo: dto.claimNo, pharmacy: dto.pharmacy.name, amount },
    actorId: user.id,
  });
  return dto;
}

export async function listReturns(
  user: SessionUser,
  q: ReturnListQuery,
): Promise<{ items: ReturnDto[]; total: number }> {
  const where: Prisma.ReturnClaimWhereInput = {
    AND: [
      await visibleWhere(user),
      {
        ...(q.status && { status: q.status }),
        ...(q.pharmacyId && { pharmacyId: q.pharmacyId }),
        ...(q.q && {
          OR: [
            { claimNo: { contains: q.q, mode: "insensitive" } },
            { pharmacy: { name: { contains: q.q, mode: "insensitive" } } },
          ],
        }),
      },
    ],
  };
  const [rows, total] = await Promise.all([
    db.returnClaim.findMany({ where, select, orderBy: { createdAt: "desc" }, ...skipTake(q) }),
    db.returnClaim.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

export async function getReturn(user: SessionUser, id: string): Promise<ReturnDto> {
  const row = await db.returnClaim.findFirst({
    where: { AND: [{ id }, await visibleWhere(user)] },
    select,
  });
  if (!row) throw new AppError("NOT_FOUND", "Return not found");
  return toDto(row);
}

/** The claim, if visible and its depot is the decider's. */
async function forDecision(user: SessionUser, id: string) {
  const claim = await getReturn(user, id);
  if (!depotInScope(await getDepotScope(user), claim.depot.id)) {
    throw new AppError("FORBIDDEN", "Only the pharmacy's depot can decide this", {
      reason: "not_your_depot",
    });
  }
  return claim;
}

function tellFiler(
  user: SessionUser,
  claim: ReturnDto,
  type: "return.approved" | "return.rejected",
) {
  return notify({
    type,
    to: async () => {
      const row = await db.returnClaim.findFirst({
        where: { id: claim.id },
        select: { createdById: true },
      });
      return [row?.createdById];
    },
    params: { claimNo: claim.claimNo, pharmacy: claim.pharmacy.name },
    actorId: user.id,
  });
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

/** Locks pharmacy then claim (same order as order processing) and checks it is still PENDING. */
async function lockPending(tx: Tx, claim: ReturnDto) {
  await tx.$queryRaw`SELECT id FROM "Pharmacy" WHERE id = ${claim.pharmacy.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "ReturnClaim" WHERE id = ${claim.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  const { status } = await tx.returnClaim.findFirstOrThrow({
    where: { id: claim.id },
    select: { status: true },
  });
  if (status !== "PENDING") {
    throw new AppError("CONFLICT", "This claim was already decided", {
      reason: "wrong_status",
      status,
    });
  }
}

/**
 * Approve: credit the due and restock GOOD lines into the depot batch (created when the depot
 * never had it; a batch number with another expiry is refused). One transaction.
 */
export async function approveReturn(
  user: SessionUser,
  id: string,
  data: z.output<typeof approveReturnSchema>,
  meta: RequestMeta,
): Promise<ReturnDto> {
  const claim = await forDecision(user, id);
  const tenantId = getTenantId();
  const due = await db.$transaction(async (tx) => {
    await lockPending(tx, claim);
    for (const line of claim.lines.filter((l) => restocks(l.condition))) {
      const expiry = dayToDate(line.expiry);
      await tx.stockItem.createMany({
        data: [
          {
            depotId: claim.depot.id,
            productId: line.productId,
            batchNo: line.batchNo,
            expiry,
            qty: 0,
          },
        ],
        skipDuplicates: true,
      });
      await tx.$queryRaw`
        SELECT id FROM "StockItem"
        WHERE "tenantId" = ${tenantId} AND "depotId" = ${claim.depot.id}
          AND "productId" = ${line.productId} AND "batchNo" = ${line.batchNo}
        FOR UPDATE`;
      const item = await tx.stockItem.findFirstOrThrow({
        where: { depotId: claim.depot.id, productId: line.productId, batchNo: line.batchNo },
        select: { id: true, expiry: true },
      });
      if (dateToDay(item.expiry) !== line.expiry) {
        throw invalid("batch_expiry_mismatch", { batchNo: line.batchNo });
      }
      await tx.stockItem.update({ where: { id: item.id }, data: { qty: { increment: line.qty } } });
      await tx.stockMovement.create({
        data: {
          stockItemId: item.id,
          type: "RETURN",
          qty: line.qty,
          reference: claim.claimNo,
          createdById: user.id,
        },
      });
    }
    const pharmacy = await tx.pharmacy.findFirstOrThrow({
      where: { id: claim.pharmacy.id },
      select: { dueAmount: true },
    });
    const before = pharmacy.dueAmount.toFixed(2);
    const after = addDue(before, -toPaisa(claim.amount));
    await tx.pharmacy.update({
      where: { id: claim.pharmacy.id },
      data: { dueAmount: new Prisma.Decimal(after) },
    });
    await tx.returnClaim.update({
      where: { id: claim.id },
      data: {
        status: "APPROVED",
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote: data.note,
      },
    });
    return { before, after };
  });
  await audit(user, meta, {
    entity: "ReturnClaim",
    entityId: claim.id,
    action: "return.approve",
    before: { status: "PENDING", pharmacyDue: due.before },
    after: {
      status: "APPROVED",
      pharmacyDue: due.after,
      credited: claim.amount,
      restocked: claim.lines.filter((l) => restocks(l.condition)).map((l) => [l.batchNo, l.qty]),
      note: data.note,
    },
  });
  await tellFiler(user, claim, "return.approved");
  return getReturn(user, claim.id);
}

export async function rejectReturn(
  user: SessionUser,
  id: string,
  data: z.output<typeof rejectReturnSchema>,
  meta: RequestMeta,
): Promise<ReturnDto> {
  const claim = await forDecision(user, id);
  await db.$transaction(async (tx) => {
    await lockPending(tx, claim);
    await tx.returnClaim.update({
      where: { id: claim.id },
      data: {
        status: "REJECTED",
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote: data.reason,
      },
    });
  });
  await audit(user, meta, {
    entity: "ReturnClaim",
    entityId: claim.id,
    action: "return.reject",
    before: { status: "PENDING" },
    after: { status: "REJECTED", reason: data.reason },
  });
  await tellFiler(user, claim, "return.rejected");
  return getReturn(user, claim.id);
}
