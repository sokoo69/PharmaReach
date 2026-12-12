import { randomInt } from "node:crypto";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope, territoryWhere } from "@/modules/assignments/scope";
import { getDepotScope } from "@/modules/depots/scope";
import { notify } from "@/modules/notifications/notify";
import { depotStaff, usersWithPermission } from "@/modules/notifications/recipients";
import { PERMS } from "@/lib/permissions";
import { canOrder, creditView, fromPaisa, initialStatus, resolveDepot, toPaisa } from "./rules";
import type { OrderData, OrderDto, OrderListQuery, OrderStatus } from "./schema";

const ref = { select: { id: true, code: true, name: true } } as const;
export const select = {
  id: true,
  orderNo: true,
  clientUuid: true,
  status: true,
  total: true,
  creditLimit: true,
  dueAmount: true,
  note: true,
  receivedBy: true,
  orderedAt: true,
  pharmacy: { select: { id: true, name: true, address: true } },
  mpo: { select: { id: true, name: true } },
  depot: ref,
  distributor: ref,
  items: {
    select: { productId: true, qty: true, unitPrice: true, lineTotal: true, product: ref },
    orderBy: { product: { name: "asc" } },
  },
} satisfies Prisma.OrderSelect;
type Row = Prisma.OrderGetPayload<{ select: typeof select }>;

export const toDto = (r: Row): OrderDto => ({
  id: r.id,
  orderNo: r.orderNo,
  clientUuid: r.clientUuid,
  status: r.status as OrderStatus,
  pharmacy: r.pharmacy,
  mpo: r.mpo,
  depot: r.depot,
  distributor: r.distributor,
  total: r.total.toFixed(2),
  creditLimit: r.creditLimit.toFixed(2),
  dueAmount: r.dueAmount.toFixed(2),
  note: r.note,
  receivedBy: r.receivedBy,
  orderedAt: r.orderedAt.toISOString(),
  items: r.items.map((i) => ({
    productId: i.productId,
    code: i.product.code,
    name: i.product.name,
    qty: i.qty,
    unitPrice: i.unitPrice.toFixed(2),
    lineTotal: i.lineTotal.toFixed(2),
  })),
});

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O, 1/I
/** "261203-7KQ2MX" (prefix + Dhaka day + 6 random characters), e.g. order and return numbers. */
export function newRef(at: Date, prefix = ""): string {
  const day = dhakaDate(at).slice(2).replaceAll("-", "");
  const rand = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${prefix}${day}-${rand}`;
}

async function coverageMap() {
  const [nodes, coverage] = await Promise.all([
    db.orgNode.findMany({
      where: { deletedAt: null },
      select: { id: true, parentId: true, type: true },
    }),
    db.depotCoverage.findMany({
      where: { depot: { deletedAt: null } },
      select: { nodeId: true, depotId: true },
    }),
  ]);
  return { nodes, coverage: new Map(coverage.map((c) => [c.nodeId, c.depotId])) };
}

/** The depot serving a territory, through DepotCoverage up the org tree. */
export async function depotForTerritory(territoryId: string): Promise<string | null> {
  const { nodes, coverage } = await coverageMap();
  return resolveDepot(nodes, coverage, territoryId);
}

/** Territories whose pharmacies these depots serve (the nearest covering depot wins). */
export async function territoriesServedBy(depotIds: readonly string[]): Promise<string[]> {
  if (!depotIds.length) return [];
  const { nodes, coverage } = await coverageMap();
  const wanted = new Set(depotIds);
  return nodes
    .filter((n) => n.type === "TERRITORY")
    .filter((n) => wanted.has(resolveDepot(nodes, coverage, n.id) ?? ""))
    .map((n) => n.id);
}

const uniqueOn = (err: unknown, field: string) =>
  err instanceof Prisma.PrismaClientKnownRequestError &&
  err.code === "P2002" &&
  JSON.stringify(err.meta ?? {}).includes(field);

/**
 * Takes a pharmacy order. Idempotent on clientUuid: an order the phone sends twice is stored once.
 * The pharmacy must be in the MPO's territory scope and ACTIVE; products are priced now; the order
 * goes to the depot mapped to the pharmacy's territory. Over the credit limit → CREDIT_HOLD.
 * `at`: device time for offline orders.
 */
export async function createOrder(
  user: SessionUser,
  data: OrderData,
  meta: RequestMeta,
  at: Date = new Date(),
): Promise<OrderDto> {
  const existing = await db.order.findFirst({ where: { clientUuid: data.clientUuid }, select });
  if (existing) {
    if (existing.mpo.id !== user.id) throw new AppError("CONFLICT", "Order id already used");
    return toDto(existing);
  }
  const scope = await getTerritoryScope(user);
  const pharmacy = await db.pharmacy.findFirst({
    where: { id: data.pharmacyId, deletedAt: null, ...territoryWhere(scope) },
    select: { id: true, territoryId: true, status: true, creditLimit: true, dueAmount: true },
  });
  if (!pharmacy) throw new AppError("NOT_FOUND", "Pharmacy not found", { reason: "not_found" });
  if (!canOrder(pharmacy.status)) {
    throw new AppError("VALIDATION", "This pharmacy cannot order now", {
      reason: "pharmacy_not_active",
      status: pharmacy.status,
    });
  }
  const products = await db.product.findMany({
    where: { id: { in: data.items.map((i) => i.productId) }, deletedAt: null },
    select: { id: true, price: true },
  });
  const price = new Map(products.map((p) => [p.id, p.price.toFixed(2)]));
  const missing = data.items.find((i) => !price.has(i.productId));
  if (missing) {
    throw new AppError("VALIDATION", "A product is no longer sold", {
      reason: "product_unavailable",
      productId: missing.productId,
    });
  }
  const depotId = await depotForTerritory(pharmacy.territoryId);
  if (!depotId) {
    throw new AppError("VALIDATION", "No depot serves this pharmacy's territory", {
      reason: "no_depot",
    });
  }
  const lines = data.items.map((i) => {
    const unit = toPaisa(price.get(i.productId)!);
    return { ...i, unitPrice: fromPaisa(unit), lineTotal: fromPaisa(unit * i.qty) };
  });
  const total = fromPaisa(lines.reduce((n, l) => n + toPaisa(l.lineTotal), 0));
  const creditLimit = pharmacy.creditLimit.toFixed(2);
  const dueAmount = pharmacy.dueAmount.toFixed(2);
  const { overLimit } = creditView({ creditLimit, due: dueAmount, total });
  const status = initialStatus(overLimit);

  let id = "";
  for (let attempt = 0; !id; attempt++) {
    try {
      id = await db.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            orderNo: newRef(at),
            clientUuid: data.clientUuid,
            pharmacyId: pharmacy.id,
            mpoId: user.id,
            depotId,
            territoryId: pharmacy.territoryId,
            status,
            total: new Prisma.Decimal(total),
            creditLimit: new Prisma.Decimal(creditLimit),
            dueAmount: new Prisma.Decimal(dueAmount),
            note: data.note,
            orderedAt: at,
          },
          select: { id: true },
        });
        await tx.orderEvent.create({
          data: { orderId: order.id, status, actorId: user.id, createdAt: at },
        });
        await tx.orderItem.createMany({
          data: lines.map((l) => ({
            orderId: order.id,
            productId: l.productId,
            qty: l.qty,
            unitPrice: new Prisma.Decimal(l.unitPrice),
            lineTotal: new Prisma.Decimal(l.lineTotal),
          })),
        });
        return order.id;
      });
    } catch (err) {
      // The same order arriving twice at once: the second returns the first.
      if (uniqueOn(err, "clientUuid")) {
        const first = await db.order.findFirstOrThrow({
          where: { clientUuid: data.clientUuid },
          select,
        });
        return toDto(first);
      }
      if (!uniqueOn(err, "orderNo") || attempt >= 4) throw err;
    }
  }
  const dto = toDto(await db.order.findFirstOrThrow({ where: { id }, select }));
  await audit(user, meta, {
    entity: "Order",
    entityId: id,
    action: "order.create",
    after: {
      orderNo: dto.orderNo,
      pharmacyId: pharmacy.id,
      depotId,
      status,
      total,
      creditLimit,
      dueAmount,
      items: lines.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })),
    },
  });
  // Over the limit: only someone with pharmacy:credit can let it through.
  const held = status === "CREDIT_HOLD";
  await notify({
    type: held ? "order.credit_hold" : "order.created",
    to: async () => [
      ...(await depotStaff(depotId)),
      ...(held ? await usersWithPermission(PERMS.pharmacy.credit) : []),
    ],
    params: { orderNo: dto.orderNo, pharmacy: dto.pharmacy.name, total },
    actorId: user.id,
  });
  return dto;
}

/**
 * Orders a user may see: national → all; others → orders of pharmacies in their territory scope
 * (MPO, line managers) or routed to their depot (Depot Manager).
 */
export async function visibleWhere(user: SessionUser): Promise<Prisma.OrderWhereInput> {
  const [territories, depots] = await Promise.all([getTerritoryScope(user), getDepotScope(user)]);
  if (territories.all || depots.all) return {};
  return {
    OR: [{ territoryId: { in: territories.territoryIds } }, { depotId: { in: depots.depotIds } }],
  };
}

export async function listOrders(
  user: SessionUser,
  q: OrderListQuery,
): Promise<{ items: OrderDto[]; total: number }> {
  const where: Prisma.OrderWhereInput = {
    AND: [
      await visibleWhere(user),
      {
        ...(q.status && { status: q.status }),
        ...(q.pharmacyId && { pharmacyId: q.pharmacyId }),
        ...(q.mine && { mpoId: user.id }),
        ...(q.q && {
          OR: [
            { orderNo: { contains: q.q, mode: "insensitive" } },
            { pharmacy: { name: { contains: q.q, mode: "insensitive" } } },
          ],
        }),
      },
    ],
  };
  const [rows, total] = await Promise.all([
    db.order.findMany({ where, select, orderBy: { orderedAt: "desc" }, ...skipTake(q) }),
    db.order.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}
