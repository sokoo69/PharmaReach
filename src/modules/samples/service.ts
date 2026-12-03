import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope, inScope } from "@/modules/assignments/scope";
import { getTerritoryAt } from "@/modules/assignments/service";
import { plannableMonths } from "@/modules/tour-plans/rules";
import { batchAvailable, batchOut, checkAllocation, isExpired, isNearExpiry } from "./rules";
import type {
  AllocationRow,
  BatchDto,
  MpoStock,
  allocationInputSchema,
  batchInputSchema,
  batchUpdateSchema,
} from "./schema";
import type { z } from "zod";

const today = () => dhakaDate(new Date());
const product = { select: { id: true, code: true, name: true } } as const;

async function toBatchDtos(
  batches: {
    id: string;
    batchNo: string;
    expiry: Date;
    qtyReceived: number;
    product: BatchDto["product"];
  }[],
): Promise<BatchDto[]> {
  const ledger = await db.sampleLedger.groupBy({
    by: ["batchId", "type"],
    where: { batchId: { in: batches.map((b) => b.id) }, type: { in: ["ALLOCATE", "RETURN"] } },
    _sum: { qty: true },
  });
  const now = today();
  return batches.map((b) => {
    const entries = ledger
      .filter((l) => l.batchId === b.id)
      .map((l) => ({ type: l.type, qty: l._sum.qty ?? 0 }));
    const expiry = dateToDay(b.expiry);
    return {
      id: b.id,
      product: b.product,
      batchNo: b.batchNo,
      expiry,
      qtyReceived: b.qtyReceived,
      qtyOut: batchOut(entries),
      qtyAvailable: batchAvailable(b.qtyReceived, entries),
      expired: isExpired(expiry, now),
      nearExpiry: isNearExpiry(expiry, now),
    };
  });
}

const batchSelect = { id: true, batchNo: true, expiry: true, qtyReceived: true, product } as const;

/** All batches, soonest expiry first (expired ones last). */
export async function listBatches(): Promise<BatchDto[]> {
  const rows = await db.sampleBatch.findMany({ select: batchSelect, orderBy: [{ expiry: "asc" }] });
  const dtos = await toBatchDtos(rows);
  return [...dtos.filter((b) => !b.expired), ...dtos.filter((b) => b.expired)];
}

export async function createBatch(
  actor: SessionUser,
  data: z.output<typeof batchInputSchema>,
  meta: RequestMeta,
): Promise<BatchDto> {
  const p = await db.product.findFirst({
    where: { id: data.productId, deletedAt: null },
    select: { id: true },
  });
  if (!p) throw new AppError("VALIDATION", "Unknown product", { field: "productId" });
  try {
    const row = await db.sampleBatch.create({
      data: {
        productId: data.productId,
        batchNo: data.batchNo,
        expiry: dayToDate(data.expiry),
        qtyReceived: data.qtyReceived,
      },
      select: batchSelect,
    });
    await audit(actor, meta, {
      entity: "SampleBatch",
      entityId: row.id,
      action: "sample_batch.create",
      after: data,
    });
    return (await toBatchDtos([row]))[0];
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "This batch number already exists for the product", {
        reason: "batch_exists",
      });
    }
    throw err;
  }
}

/** Expiry and received quantity; received can never drop below what is already out with MPOs. */
export async function updateBatch(
  actor: SessionUser,
  id: string,
  data: z.output<typeof batchUpdateSchema>,
  meta: RequestMeta,
): Promise<BatchDto> {
  const before = await db.sampleBatch.findFirst({ where: { id }, select: batchSelect });
  if (!before) throw new AppError("NOT_FOUND", "Batch not found");
  const [dto] = await toBatchDtos([before]);
  if (data.qtyReceived < dto.qtyOut) {
    throw new AppError("VALIDATION", "Received quantity is below what is already allocated", {
      reason: "below_allocated",
      qtyOut: dto.qtyOut,
    });
  }
  const row = await db.sampleBatch.update({
    where: { id },
    data: { expiry: dayToDate(data.expiry), qtyReceived: data.qtyReceived },
    select: batchSelect,
  });
  await audit(actor, meta, {
    entity: "SampleBatch",
    entityId: id,
    action: "sample_batch.update",
    before: { expiry: dto.expiry, qtyReceived: dto.qtyReceived },
    after: data,
  });
  return (await toBatchDtos([row]))[0];
}

/** The MPO must hold a territory today inside the allocator's scope. */
async function assertAllocatable(actor: SessionUser, mpoId: string): Promise<void> {
  const territory = await getTerritoryAt(mpoId, new Date());
  if (!territory || !inScope(await getTerritoryScope(actor), territory.id)) {
    throw new AppError("NOT_FOUND", "Field person not found", { field: "mpoId" });
  }
}

/**
 * Moves `qty` of a batch to an MPO for a month: one ALLOCATE ledger row and the monthly total, in
 * one transaction that locks the batch row, so two allocations at once can never take more than
 * the batch has.
 */
export async function allocate(
  actor: SessionUser,
  data: z.output<typeof allocationInputSchema>,
  meta: RequestMeta,
): Promise<AllocationRow> {
  await assertAllocatable(actor, data.mpoId);
  const id = await db.$transaction(async (tx) => {
    // Row lock: a concurrent allocation of this batch waits here until we commit, then sees
    // our ledger row. Works under the default isolation level, with no retry loop.
    const locked = await tx.sampleBatch.updateMany({
      where: { id: data.batchId },
      data: { updatedAt: new Date() },
    });
    if (!locked.count) throw new AppError("NOT_FOUND", "Batch not found", { field: "batchId" });
    const batch = await tx.sampleBatch.findFirstOrThrow({
      where: { id: data.batchId },
      select: { id: true, productId: true, expiry: true, qtyReceived: true },
    });
    const moved = await tx.sampleLedger.groupBy({
      by: ["type"],
      where: { batchId: batch.id, type: { in: ["ALLOCATE", "RETURN"] } },
      _sum: { qty: true },
    });
    const available = batchAvailable(
      batch.qtyReceived,
      moved.map((m) => ({ type: m.type, qty: m._sum.qty ?? 0 })),
    );
    const check = checkAllocation({
      qty: data.qty,
      month: data.month,
      openMonths: plannableMonths(today()),
      expiry: dateToDay(batch.expiry),
      today: today(),
      available,
    });
    if (!check.ok) {
      throw new AppError("VALIDATION", "This allocation is not possible", {
        reason: check.reason,
        available,
      });
    }
    const row = await tx.sampleLedger.create({
      data: {
        mpoId: data.mpoId,
        batchId: batch.id,
        type: "ALLOCATE",
        qty: data.qty,
        month: data.month,
        note: data.note || null,
        createdById: actor.id,
      },
      select: { id: true },
    });
    await tx.sampleAllocation.upsert({
      where: {
        tenantId_mpoId_month_productId: {
          tenantId: actor.tenantId,
          mpoId: data.mpoId,
          month: data.month,
          productId: batch.productId,
        },
      },
      create: {
        mpoId: data.mpoId,
        month: data.month,
        productId: batch.productId,
        qty: data.qty,
      },
      update: { qty: { increment: data.qty } },
    });
    return row.id;
  });
  await audit(actor, meta, {
    entity: "SampleLedger",
    entityId: id,
    action: "sample.allocate",
    after: data,
  });
  return (await listAllocations(actor, { month: data.month, ids: [id] }))[0];
}

/** Allocation movements of a month, newest first, limited to MPOs in the viewer's scope. */
export async function listAllocations(
  viewer: SessionUser,
  q: { month: string; mpoId?: string; ids?: string[] },
): Promise<AllocationRow[]> {
  const scope = await getTerritoryScope(viewer);
  const rows = await db.sampleLedger.findMany({
    where: {
      type: "ALLOCATE",
      month: q.month,
      ...(q.mpoId && { mpoId: q.mpoId }),
      ...(q.ids && { id: { in: q.ids } }),
    },
    select: {
      id: true,
      createdAt: true,
      month: true,
      qty: true,
      note: true,
      mpo: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      batch: { select: { id: true, batchNo: true, expiry: true, product } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const visible = scope.all ? null : new Set(await mpoIdsInScope(scope.territoryIds));
  return rows
    .filter((r) => !visible || visible.has(r.mpo.id) || r.mpo.id === viewer.id)
    .map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      month: r.month ?? q.month,
      mpo: r.mpo,
      product: r.batch.product,
      batch: { id: r.batch.id, batchNo: r.batch.batchNo, expiry: dateToDay(r.batch.expiry) },
      qty: r.qty,
      note: r.note,
      by: r.createdBy.name,
    }));
}

export async function mpoIdsInScope(territoryIds: string[]): Promise<string[]> {
  const t = dayToDate(today());
  const rows = await db.territoryAssignment.findMany({
    where: {
      territoryId: { in: territoryIds },
      startDate: { lte: t },
      OR: [{ endDate: null }, { endDate: { gt: t } }],
    },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/**
 * An MPO's sample stock by batch (non-zero only) and this month's allocation. Viewers: the MPO
 * themselves, or anyone with sample:read whose scope covers the MPO's territory.
 */
export async function getMpoStock(viewer: SessionUser, mpoId: string): Promise<MpoStock> {
  if (mpoId !== viewer.id) {
    if (!can(viewer, PERMS.sample.read)) throw new AppError("NOT_FOUND", "Not found");
    const territory = await getTerritoryAt(mpoId, new Date());
    const scope = await getTerritoryScope(viewer);
    if (!scope.all && (!territory || !inScope(scope, territory.id)))
      throw new AppError("NOT_FOUND", "Not found");
  }
  const person = await db.user.findFirst({
    where: { id: mpoId },
    select: { id: true, name: true },
  });
  if (!person) throw new AppError("NOT_FOUND", "Not found");
  const month = today().slice(0, 7);
  const [sums, allocations] = await Promise.all([
    db.sampleLedger.groupBy({ by: ["batchId"], where: { mpoId }, _sum: { qty: true } }),
    db.sampleAllocation.findMany({
      where: { mpoId, month },
      select: { qty: true, product },
      orderBy: { product: { name: "asc" } },
    }),
  ]);
  const held = sums.filter((s) => (s._sum.qty ?? 0) !== 0);
  const batches = await db.sampleBatch.findMany({
    where: { id: { in: held.map((h) => h.batchId) } },
    select: batchSelect,
  });
  const byId = new Map(batches.map((b) => [b.id, b]));
  const now = today();
  const lines = held
    .map((h) => {
      const b = byId.get(h.batchId)!;
      const expiry = dateToDay(b.expiry);
      return {
        batch: {
          id: b.id,
          batchNo: b.batchNo,
          expiry,
          expired: isExpired(expiry, now),
          nearExpiry: isNearExpiry(expiry, now),
        },
        product: b.product,
        // The ledger sum is the MPO's stock of this batch (see rules.mpoStock).
        qty: h._sum.qty ?? 0,
      };
    })
    .sort(
      (a, b) =>
        a.product.name.localeCompare(b.product.name) ||
        a.batch.expiry.localeCompare(b.batch.expiry),
    );
  return {
    mpo: person,
    lines,
    month,
    allocated: allocations.map((a) => ({ product: a.product, qty: a.qty })),
  };
}
