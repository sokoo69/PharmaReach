/**
 * Incentive months: freeze / reopen, the calculation trail (IncentiveRun) and MPO disputes.
 * Every change to a month (calculate, freeze, reopen, dispute) runs under that month's
 * IncentivePeriod row lock, so a month cannot be frozen half-way through a calculation.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { mpoIdsInScope } from "@/modules/samples/service";
import { getTenantId } from "@/lib/tenant-context";
import type { TargetType } from "@/modules/targets/schema";
import { notify } from "@/modules/notifications/notify";
import { usersWithPermission } from "@/modules/notifications/recipients";
import { PERMS } from "@/lib/permissions";
import { checkFreeze } from "./rules";
import type { DisputeDto, DisputeStatus, PeriodDto, RunDto } from "./schema";

export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** Creates the month's row if needed, locks it, and returns its status. */
export async function lockPeriod(tx: Tx, month: string): Promise<"OPEN" | "FROZEN"> {
  await tx.incentivePeriod.createMany({ data: [{ month }], skipDuplicates: true });
  const tenantId = getTenantId();
  await tx.$queryRaw`SELECT id FROM "IncentivePeriod" WHERE "tenantId" = ${tenantId} AND month = ${month} FOR UPDATE`;
  const p = await tx.incentivePeriod.findFirstOrThrow({
    where: { month },
    select: { status: true },
  });
  return p.status;
}

export const frozenError = () =>
  new AppError("CONFLICT", "This month is frozen", { reason: "period_frozen" });

export async function periodStatus(month: string): Promise<"OPEN" | "FROZEN"> {
  const p = await db.incentivePeriod.findFirst({ where: { month }, select: { status: true } });
  return p?.status ?? "OPEN";
}

const runSelect = {
  id: true,
  basis: true,
  thresholdPct: true,
  ratePct: true,
  people: true,
  changed: true,
  total: true,
  reason: true,
  createdAt: true,
  runBy: { select: { name: true } },
} satisfies Prisma.IncentiveRunSelect;

export async function getPeriod(month: string): Promise<PeriodDto> {
  const [p, runs, openDisputes] = await Promise.all([
    db.incentivePeriod.findFirst({
      where: { month },
      select: {
        status: true,
        frozenAt: true,
        reopenedAt: true,
        reopenReason: true,
        paidOn: true,
        paymentRef: true,
        paidBy: { select: { name: true } },
        frozenBy: { select: { name: true } },
        reopenedBy: { select: { name: true } },
      },
    }),
    db.incentiveRun.findMany({
      where: { month },
      select: runSelect,
      orderBy: { createdAt: "desc" },
    }),
    db.incentiveDispute.count({ where: { month, status: "OPEN" } }),
  ]);
  return {
    month,
    status: p?.status ?? "OPEN",
    frozenBy: p?.status === "FROZEN" ? (p.frozenBy?.name ?? null) : null,
    frozenAt: p?.status === "FROZEN" ? (p.frozenAt?.toISOString() ?? null) : null,
    reopenedBy: p?.reopenedBy?.name ?? null,
    reopenedAt: p?.reopenedAt?.toISOString() ?? null,
    reopenReason: p?.reopenReason ?? null,
    paid: p?.paidOn
      ? { on: dateToDay(p.paidOn), reference: p.paymentRef ?? "", by: p.paidBy?.name ?? "" }
      : null,
    runs: runs.map((r): RunDto => ({
      id: r.id,
      basis: r.basis as TargetType,
      thresholdPct: r.thresholdPct.toFixed(2),
      ratePct: r.ratePct.toFixed(2),
      people: r.people,
      changed: r.changed,
      total: r.total.toFixed(2),
      reason: r.reason,
      runBy: r.runBy.name,
      createdAt: r.createdAt.toISOString(),
    })),
    openDisputes,
  };
}

export async function freezeMonth(
  actor: SessionUser,
  month: string,
  meta: RequestMeta,
): Promise<PeriodDto> {
  await db.$transaction(async (tx) => {
    const status = await lockPeriod(tx, month);
    const [runs, openDisputes] = await Promise.all([
      tx.incentiveRun.count({ where: { month } }),
      tx.incentiveDispute.count({ where: { month, status: "OPEN" } }),
    ]);
    const check = checkFreeze({
      month,
      currentMonth: dhakaDate(new Date()).slice(0, 7),
      status,
      runs,
      openDisputes,
    });
    if (!check.ok) {
      throw new AppError("CONFLICT", "This month cannot be frozen", { reason: check.reason });
    }
    await tx.incentivePeriod.update({
      where: { tenantId_month: { tenantId: actor.tenantId, month } },
      data: { status: "FROZEN", frozenById: actor.id, frozenAt: new Date() },
    });
  });
  await audit(actor, meta, {
    entity: "IncentivePeriod",
    entityId: month,
    action: "incentive.freeze",
    before: { status: "OPEN" },
    after: { status: "FROZEN" },
  });
  return getPeriod(month);
}

/** incentive:approve only: reopen a frozen month, with a reason (kept on the period and audited). */
export async function reopenMonth(
  actor: SessionUser,
  month: string,
  reason: string,
  meta: RequestMeta,
): Promise<PeriodDto> {
  await db.$transaction(async (tx) => {
    const status = await lockPeriod(tx, month);
    if (status !== "FROZEN") {
      throw new AppError("CONFLICT", "This month is not frozen", { reason: "not_frozen" });
    }
    await assertUnpaid(tx, month);
    await tx.incentivePeriod.update({
      where: { tenantId_month: { tenantId: actor.tenantId, month } },
      data: {
        status: "OPEN",
        reopenedById: actor.id,
        reopenedAt: new Date(),
        reopenReason: reason,
      },
    });
  });
  await audit(actor, meta, {
    entity: "IncentivePeriod",
    entityId: month,
    action: "incentive.reopen",
    before: { status: "FROZEN" },
    after: { status: "OPEN", reason },
  });
  return getPeriod(month);
}

/** Money that went out cannot be changed by reopening or paying again. Call under lockPeriod. */
async function assertUnpaid(tx: Tx, month: string): Promise<void> {
  const p = await tx.incentivePeriod.findFirstOrThrow({
    where: { month },
    select: { paidOn: true },
  });
  if (p.paidOn) {
    throw new AppError("CONFLICT", "This month is already paid", { reason: "already_paid" });
  }
}

/** incentive:payout: the whole frozen month was paid out. Tells every MPO who gets something. */
export async function markPaid(
  actor: SessionUser,
  data: { month: string; paidOn: string; reference: string },
  meta: RequestMeta,
): Promise<PeriodDto> {
  const { month, paidOn, reference } = data;
  if (paidOn > dhakaDate(new Date())) {
    throw new AppError("VALIDATION", "Payment day is in the future", { reason: "future_day" });
  }
  await db.$transaction(async (tx) => {
    const status = await lockPeriod(tx, month);
    if (status !== "FROZEN") {
      throw new AppError("CONFLICT", "Freeze the month before paying", { reason: "not_frozen" });
    }
    await assertUnpaid(tx, month);
    await tx.incentivePeriod.update({
      where: { tenantId_month: { tenantId: actor.tenantId, month } },
      data: {
        paidById: actor.id,
        paidAt: new Date(),
        paidOn: dayToDate(paidOn),
        paymentRef: reference,
      },
    });
  });
  await audit(actor, meta, {
    entity: "IncentivePeriod",
    entityId: month,
    action: "incentive.payout",
    after: { paidOn, reference },
  });
  const results = await db.incentiveResult.findMany({
    where: { month, amount: { gt: 0 } },
    select: { mpoId: true, amount: true },
  });
  for (const r of results) {
    await notify({
      type: "incentive.paid",
      to: [r.mpoId],
      params: { month, total: r.amount.toFixed(2) },
      actorId: actor.id,
    });
  }
  return getPeriod(month);
}

// ---------- disputes ----------

const disputeSelect = {
  id: true,
  month: true,
  reason: true,
  status: true,
  createdAt: true,
  resolutionNote: true,
  resolvedAt: true,
  mpo: { select: { id: true, name: true } },
  result: { select: { amount: true } },
  resolvedBy: { select: { name: true } },
} satisfies Prisma.IncentiveDisputeSelect;
type DisputeRow = Prisma.IncentiveDisputeGetPayload<{ select: typeof disputeSelect }>;

export const toDisputeDto = (r: DisputeRow): DisputeDto => ({
  id: r.id,
  month: r.month,
  mpo: r.mpo,
  amount: r.result.amount.toFixed(2),
  reason: r.reason,
  status: r.status as DisputeStatus,
  createdAt: r.createdAt.toISOString(),
  resolutionNote: r.resolutionNote,
  resolvedBy: r.resolvedBy?.name ?? null,
  resolvedAt: r.resolvedAt?.toISOString() ?? null,
});

export async function latestDispute(mpoId: string, month: string): Promise<DisputeDto | null> {
  const r = await db.incentiveDispute.findFirst({
    where: { mpoId, month },
    select: disputeSelect,
    orderBy: { createdAt: "desc" },
  });
  return r ? toDisputeDto(r) : null;
}

/** The MPO flags their own calculated result while the month is open. */
export async function createDispute(
  user: SessionUser,
  month: string,
  reason: string,
  meta: RequestMeta,
): Promise<DisputeDto> {
  const result = await db.incentiveResult.findFirst({
    where: { mpoId: user.id, month },
    select: { id: true, amount: true },
  });
  if (!result) {
    throw new AppError("NOT_FOUND", "No calculated incentive for this month", {
      reason: "no_result",
    });
  }
  let id: string;
  try {
    id = await db.$transaction(async (tx) => {
      if ((await lockPeriod(tx, month)) === "FROZEN") throw frozenError();
      const row = await tx.incentiveDispute.create({
        data: { resultId: result.id, mpoId: user.id, month, reason },
        select: { id: true },
      });
      return row.id;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "You already have an open dispute for this month", {
        reason: "already_open",
      });
    }
    throw err;
  }
  await audit(user, meta, {
    entity: "IncentiveDispute",
    entityId: id,
    action: "incentive.dispute",
    after: { month, amount: result.amount.toFixed(2), reason },
  });
  await notify({
    type: "incentive.disputed",
    to: () => usersWithPermission(PERMS.incentive.manage),
    params: { name: user.name ?? "", month },
    actorId: user.id,
  });
  return toDisputeDto(
    await db.incentiveDispute.findFirstOrThrow({ where: { id }, select: disputeSelect }),
  );
}

async function scopeWhere(viewer: SessionUser): Promise<Prisma.IncentiveDisputeWhereInput> {
  const scope = await getTerritoryScope(viewer);
  return scope.all ? {} : { mpoId: { in: await mpoIdsInScope(scope.territoryIds) } };
}

export async function listDisputes(
  viewer: SessionUser,
  month: string,
  status?: DisputeStatus,
): Promise<DisputeDto[]> {
  const rows = await db.incentiveDispute.findMany({
    where: { AND: [await scopeWhere(viewer), { month, ...(status && { status }) }] },
    select: disputeSelect,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
  return rows.map(toDisputeDto);
}

/**
 * Close a dispute with a note: RESOLVE (accepted; usually followed by a recalculation) or REJECT.
 * Not one's own; only within scope.
 */
export async function resolveDispute(
  actor: SessionUser,
  id: string,
  data: { decision: "RESOLVE" | "REJECT"; note: string },
  meta: RequestMeta,
): Promise<DisputeDto> {
  const visible = await db.incentiveDispute.findFirst({
    where: { AND: [{ id }, await scopeWhere(actor)] },
    select: { mpoId: true },
  });
  if (!visible) throw new AppError("NOT_FOUND", "Dispute not found");
  if (visible.mpoId === actor.id) {
    throw new AppError("FORBIDDEN", "You cannot decide your own dispute", {
      reason: "own_request",
    });
  }
  const status = data.decision === "RESOLVE" ? "RESOLVED" : "REJECTED";
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "IncentiveDispute" WHERE id = ${id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const current = await tx.incentiveDispute.findFirstOrThrow({
      where: { id },
      select: { status: true },
    });
    if (current.status !== "OPEN") {
      throw new AppError("CONFLICT", "This dispute was already decided", {
        reason: "wrong_status",
      });
    }
    await tx.incentiveDispute.update({
      where: { id },
      data: { status, resolutionNote: data.note, resolvedById: actor.id, resolvedAt: new Date() },
    });
  });
  await audit(actor, meta, {
    entity: "IncentiveDispute",
    entityId: id,
    action: data.decision === "RESOLVE" ? "incentive.dispute_resolve" : "incentive.dispute_reject",
    before: { status: "OPEN" },
    after: { status, note: data.note },
  });
  const dto = toDisputeDto(
    await db.incentiveDispute.findFirstOrThrow({ where: { id }, select: disputeSelect }),
  );
  await notify({
    type: status === "RESOLVED" ? "incentive.dispute_resolved" : "incentive.dispute_rejected",
    to: [visible.mpoId],
    params: { month: dto.month },
    actorId: actor.id,
  });
  return dto;
}
