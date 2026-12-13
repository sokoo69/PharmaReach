import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dhakaDate } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTenantId } from "@/lib/tenant-context";
import type { Prisma } from "@/generated/prisma/client";
import { getCompanySettings } from "@/modules/settings/service";
import { findApprover } from "@/modules/tour-plans/approver";
import { notify } from "@/modules/notifications/notify";
import { raiseStockMismatch } from "./alerts";
import { checkCount, isStockMismatch, lineDiff, totalMismatch } from "./reconcile-rules";
import type { CountLineDto, MyCountScreen, SampleCountDto, countInputSchema } from "./schema";
import type { z } from "zod";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

const currentMonth = () => dhakaDate(new Date()).slice(0, 7);
const product = { select: { id: true, code: true, name: true } } as const;
const batch = { select: { id: true, batchNo: true, expiry: true, product } } as const;

const countSelect = {
  id: true,
  month: true,
  status: true,
  note: true,
  submittedAt: true,
  decidedAt: true,
  decisionNote: true,
  mpo: { select: { id: true, name: true } },
  approver: { select: { id: true, name: true } },
  lines: { select: { systemQty: true, countedQty: true, batch } },
} satisfies Prisma.SampleCountSelect;
type CountRow = Prisma.SampleCountGetPayload<{ select: typeof countSelect }>;

function toDto(r: CountRow): SampleCountDto {
  const lines: CountLineDto[] = r.lines
    .map((l) => ({
      batch: { id: l.batch.id, batchNo: l.batch.batchNo, expiry: dateToDay(l.batch.expiry) },
      product: l.batch.product,
      systemQty: l.systemQty,
      countedQty: l.countedQty,
      diff: lineDiff(l),
    }))
    .sort(
      (a, b) =>
        a.product.name.localeCompare(b.product.name) ||
        a.batch.expiry.localeCompare(b.batch.expiry),
    );
  return {
    id: r.id,
    month: r.month,
    status: r.status,
    mpo: r.mpo,
    approver: r.approver,
    note: r.note,
    submittedAt: r.submittedAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
    lines,
    mismatch: totalMismatch(r.lines),
  };
}

/** Ledger stock by batch, non-zero only (expired batches too: they still have to be counted). */
async function heldBy(c: Db | Tx, mpoId: string): Promise<Map<string, number>> {
  const sums = await c.sampleLedger.groupBy({
    by: ["batchId"],
    where: { mpoId },
    _sum: { qty: true },
  });
  return new Map(
    sums.filter((s) => (s._sum.qty ?? 0) !== 0).map((s) => [s.batchId, s._sum.qty ?? 0]),
  );
}

export async function getMyCount(user: SessionUser): Promise<MyCountScreen> {
  const month = currentMonth();
  const [held, count] = await Promise.all([
    heldBy(db, user.id),
    db.sampleCount.findFirst({ where: { mpoId: user.id, month }, select: countSelect }),
  ]);
  const batches = await db.sampleBatch.findMany({
    where: { id: { in: [...held.keys()] } },
    select: batch.select,
  });
  return {
    month,
    held: batches
      .map((b) => ({
        batch: { id: b.id, batchNo: b.batchNo, expiry: dateToDay(b.expiry) },
        product: b.product,
        qty: held.get(b.id) ?? 0,
      }))
      .sort(
        (a, b) =>
          a.product.name.localeCompare(b.product.name) ||
          a.batch.expiry.localeCompare(b.batch.expiry),
      ),
    count: count ? toDto(count) : null,
  };
}

/**
 * The MPO submits this month's physical count. The ledger stock is read under a lock on the MPO
 * (the same lock sample issue takes), so the system figure is exact at the moment of counting.
 * Submitted or rejected counts can be sent again; an approved one is final.
 */
export async function submitCount(
  user: SessionUser,
  data: z.output<typeof countInputSchema>,
  meta: RequestMeta,
): Promise<SampleCountDto> {
  const month = currentMonth();
  // Outside the transaction: both read on the global client (see samples/issue.ts).
  const [approverId, settings] = await Promise.all([findApprover(user.id), getCompanySettings()]);
  const id = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const existing = await tx.sampleCount.findFirst({
      where: { mpoId: user.id, month },
      select: { id: true, status: true },
    });
    if (existing?.status === "APPROVED") {
      throw new AppError("CONFLICT", "This month's count is already approved", {
        reason: "count_approved",
      });
    }
    const held = await heldBy(tx, user.id);
    const check = checkCount(held, data.lines);
    if (!check.ok) {
      throw new AppError("VALIDATION", "The count does not match the batches you hold", {
        reason: check.reason,
        batchId: check.batchId,
      });
    }
    const fields = {
      status: "SUBMITTED" as const,
      note: data.note || null,
      approverId,
      submittedAt: new Date(),
      decidedAt: null,
      decisionNote: null,
    };
    const count = existing
      ? await tx.sampleCount.update({
          where: { id: existing.id },
          data: fields,
          select: { id: true },
        })
      : await tx.sampleCount.create({
          data: { ...fields, mpoId: user.id, month },
          select: { id: true },
        });
    await tx.sampleCountLine.deleteMany({ where: { countId: count.id } });
    await tx.sampleCountLine.createMany({
      data: data.lines.map((l) => ({
        countId: count.id,
        batchId: l.batchId,
        systemQty: held.get(l.batchId) ?? 0,
        countedQty: l.counted,
      })),
    });
    return count.id;
  });
  const dto = toDto(await db.sampleCount.findFirstOrThrow({ where: { id }, select: countSelect }));
  await audit(user, meta, {
    entity: "SampleCount",
    entityId: id,
    action: "sample_count.submit",
    after: {
      month,
      approverId,
      mismatch: dto.mismatch,
      lines: dto.lines.map((l) => ({
        batchId: l.batch.id,
        system: l.systemQty,
        counted: l.countedQty,
      })),
    },
  });
  await notify({
    type: "sample_count.submitted",
    to: [approverId],
    params: { name: user.name ?? "", month },
    actorId: user.id,
  });
  if (isStockMismatch(dto.lines, settings.sampleAlertMismatchUnits)) {
    await raiseStockMismatch(
      { id, mpoId: user.id, month },
      dto.mismatch,
      settings.sampleAlertMismatchUnits,
    );
  }
  return dto;
}

/** Counts waiting for me (I am the approver), then the ones I decided recently. */
export async function listCountsToReview(user: SessionUser): Promise<SampleCountDto[]> {
  const [pending, decided] = await Promise.all([
    db.sampleCount.findMany({
      where: { approverId: user.id, status: "SUBMITTED" },
      select: countSelect,
      orderBy: { submittedAt: "asc" },
    }),
    db.sampleCount.findMany({
      where: { approverId: user.id, status: { in: ["APPROVED", "REJECTED"] } },
      select: countSelect,
      orderBy: { decidedAt: "desc" },
      take: 20,
    }),
  ]);
  return [...pending, ...decided].map(toDto);
}

/**
 * SUBMITTED → APPROVED | REJECTED, only by the assigned approver. Approval writes one ADJUST row per
 * batch that was off (qty = counted − system), so the ledger matches what the MPO holds.
 */
export async function decideCount(
  user: SessionUser,
  id: string,
  input: { decision: "APPROVE" | "REJECT"; note: string },
  meta: RequestMeta,
): Promise<SampleCountDto> {
  const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
  const note = input.note.trim() || null;
  const adjusted = await db.$transaction(async (tx) => {
    const moved = await tx.sampleCount.updateMany({
      where: { id, status: "SUBMITTED", approverId: user.id },
      data: { status, decidedAt: new Date(), decisionNote: note },
    });
    if (!moved.count) {
      throw new AppError("CONFLICT", "This count is not waiting for your decision", {
        reason: "not_pending",
      });
    }
    if (status !== "APPROVED") return [];
    const count = await tx.sampleCount.findFirstOrThrow({
      where: { id },
      select: {
        mpoId: true,
        month: true,
        lines: { select: { batchId: true, systemQty: true, countedQty: true } },
      },
    });
    const rows = count.lines
      .filter((l) => lineDiff(l) !== 0)
      .map((l) => ({
        mpoId: count.mpoId,
        batchId: l.batchId,
        type: "ADJUST" as const,
        qty: lineDiff(l),
        countId: id,
        note: `count ${count.month}`,
        createdById: user.id,
      }));
    if (rows.length) await tx.sampleLedger.createMany({ data: rows });
    return rows.map((r) => ({ batchId: r.batchId, qty: r.qty }));
  });
  await audit(user, meta, {
    entity: "SampleCount",
    entityId: id,
    action: status === "APPROVED" ? "sample_count.approve" : "sample_count.reject",
    before: { status: "SUBMITTED" },
    after: { status, note, adjusted },
  });
  const dto = toDto(await db.sampleCount.findFirstOrThrow({ where: { id }, select: countSelect }));
  await notify({
    type: status === "APPROVED" ? "sample_count.approved" : "sample_count.rejected",
    to: [dto.mpo.id],
    params: { month: dto.month },
    actorId: user.id,
  });
  return dto;
}
