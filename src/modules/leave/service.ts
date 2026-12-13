/**
 * Leave requests. Anyone with leave:create files their own; a line manager whose territory scope
 * covers the requester, or HR (national scope), decides; nobody decides their own. The requester
 * may cancel while pending, or before an approved leave starts. Rules: attendance/rules.ts.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import { getTenantId } from "@/lib/tenant-context";
import { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { checkLeave } from "@/modules/attendance/rules";
import { mpoIdsInScope } from "@/modules/samples/service";
import { getCompanySettings } from "@/modules/settings/service";
import { notify } from "@/modules/notifications/notify";
import { managerOf } from "@/modules/notifications/recipients";
import type {
  LeaveData,
  LeaveDto,
  LeaveListQuery,
  LeaveStatus,
  LeaveType,
  leaveDecisionSchema,
} from "./schema";
import type { z } from "zod";

const select = {
  id: true,
  type: true,
  startDate: true,
  endDate: true,
  days: true,
  reason: true,
  status: true,
  decidedAt: true,
  decisionNote: true,
  createdAt: true,
  user: { select: { id: true, name: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.LeaveRequestSelect;
type Row = Prisma.LeaveRequestGetPayload<{ select: typeof select }>;

const toDto = (r: Row): LeaveDto => ({
  id: r.id,
  user: r.user,
  type: r.type as LeaveType,
  startDate: dateToDay(r.startDate),
  endDate: dateToDay(r.endDate),
  days: r.days,
  reason: r.reason,
  status: r.status as LeaveStatus,
  decidedBy: r.decidedBy?.name ?? null,
  decidedAt: r.decidedAt?.toISOString() ?? null,
  decisionNote: r.decisionNote,
  createdAt: r.createdAt.toISOString(),
});

const today = () => dhakaDate(new Date());

/** Requests of people whose territory (today) is in the viewer's scope; national: everyone. */
async function othersWhere(viewer: SessionUser): Promise<Prisma.LeaveRequestWhereInput> {
  const scope = await getTerritoryScope(viewer);
  if (scope.all) return {};
  return { userId: { in: await mpoIdsInScope(scope.territoryIds) } };
}

export async function createLeave(
  user: SessionUser,
  data: LeaveData,
  meta: RequestMeta,
): Promise<LeaveDto> {
  const settings = await getCompanySettings();
  const check = checkLeave({ ...data, today: today(), weeklyOff: settings.weeklyOff });
  if (!check.ok) {
    throw new AppError("VALIDATION", "This leave is not possible", { reason: check.reason });
  }
  const id = await db.$transaction(async (tx) => {
    // One request at a time per person, so two overlapping requests cannot both pass the check.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const clash = await tx.leaveRequest.findFirst({
      where: {
        userId: user.id,
        status: { in: ["PENDING", "APPROVED"] },
        startDate: { lte: dayToDate(data.endDate) },
        endDate: { gte: dayToDate(data.startDate) },
      },
      select: { id: true },
    });
    if (clash) {
      throw new AppError("CONFLICT", "You already have leave in these days", {
        reason: "overlap",
      });
    }
    const row = await tx.leaveRequest.create({
      data: {
        userId: user.id,
        type: data.type,
        startDate: dayToDate(data.startDate),
        endDate: dayToDate(data.endDate),
        days: check.days,
        reason: data.reason,
      },
      select: { id: true },
    });
    return row.id;
  });
  await audit(user, meta, {
    entity: "LeaveRequest",
    entityId: id,
    action: "leave.create",
    after: { ...data, days: check.days },
  });
  await notify({
    type: "leave.requested",
    to: async () => [await managerOf(user.id)],
    params: { name: user.name ?? "", from: data.startDate, to: data.endDate, days: check.days },
    actorId: user.id,
  });
  return toDto(await db.leaveRequest.findFirstOrThrow({ where: { id }, select }));
}

/** Own rows plus those of people in scope. (An empty `{}` inside OR matches nothing in Prisma.) */
async function withOwn(viewer: SessionUser): Promise<Prisma.LeaveRequestWhereInput> {
  const others = await othersWhere(viewer);
  return Object.keys(others).length ? { OR: [{ userId: viewer.id }, others] } : {};
}

export async function listLeaves(
  viewer: SessionUser,
  q: LeaveListQuery,
  canSeeOthers: boolean,
): Promise<{ items: LeaveDto[]; total: number }> {
  const who: Prisma.LeaveRequestWhereInput =
    q.mine || !canSeeOthers ? { userId: viewer.id } : await withOwn(viewer);
  const where: Prisma.LeaveRequestWhereInput = {
    AND: [
      who,
      {
        ...(q.status && { status: q.status }),
        ...(q.q && { user: { name: { contains: q.q, mode: "insensitive" } } }),
      },
    ],
  };
  const [rows, total] = await Promise.all([
    db.leaveRequest.findMany({
      where,
      select,
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      ...skipTake(q),
    }),
    db.leaveRequest.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

/** Locks the request row and returns its current state. */
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "LeaveRequest" WHERE id = ${id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  return tx.leaveRequest.findFirstOrThrow({
    where: { id },
    select: { status: true, startDate: true, userId: true },
  });
}

export async function decideLeave(
  viewer: SessionUser,
  id: string,
  data: z.output<typeof leaveDecisionSchema>,
  meta: RequestMeta,
): Promise<LeaveDto> {
  const visible = await db.leaveRequest.findFirst({
    where: { AND: [{ id }, await othersWhere(viewer)] },
    select: { id: true, userId: true },
  });
  if (!visible) throw new AppError("NOT_FOUND", "Leave request not found");
  if (visible.userId === viewer.id) {
    throw new AppError("FORBIDDEN", "You cannot decide your own leave", { reason: "own_request" });
  }
  const status = data.decision === "APPROVE" ? "APPROVED" : "REJECTED";
  await db.$transaction(async (tx) => {
    const current = await lock(tx, id);
    if (current.status !== "PENDING") {
      throw new AppError("CONFLICT", "This request was already decided", {
        reason: "wrong_status",
        status: current.status,
      });
    }
    await tx.leaveRequest.update({
      where: { id },
      data: { status, decidedById: viewer.id, decidedAt: new Date(), decisionNote: data.note },
    });
  });
  await audit(viewer, meta, {
    entity: "LeaveRequest",
    entityId: id,
    action: data.decision === "APPROVE" ? "leave.approve" : "leave.reject",
    before: { status: "PENDING" },
    after: { status, note: data.note },
  });
  const dto = toDto(await db.leaveRequest.findFirstOrThrow({ where: { id }, select }));
  await notify({
    type: status === "APPROVED" ? "leave.approved" : "leave.rejected",
    to: [visible.userId],
    params: { from: dto.startDate, to: dto.endDate },
    actorId: viewer.id,
  });
  return dto;
}

/** The requester withdraws: while pending, or an approved leave that has not started. */
export async function cancelLeave(
  user: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<LeaveDto> {
  const own = await db.leaveRequest.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!own) throw new AppError("NOT_FOUND", "Leave request not found");
  const before = await db.$transaction(async (tx) => {
    const current = await lock(tx, id);
    const started = dateToDay(current.startDate) <= today();
    if (!(current.status === "PENDING" || (current.status === "APPROVED" && !started))) {
      throw new AppError("CONFLICT", "This leave can no longer be cancelled", {
        reason: "not_cancellable",
      });
    }
    await tx.leaveRequest.update({ where: { id }, data: { status: "CANCELLED" } });
    return current.status;
  });
  await audit(user, meta, {
    entity: "LeaveRequest",
    entityId: id,
    action: "leave.cancel",
    before: { status: before },
    after: { status: "CANCELLED" },
  });
  return toDto(await db.leaveRequest.findFirstOrThrow({ where: { id }, select }));
}
