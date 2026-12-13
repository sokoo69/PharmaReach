import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTenantId } from "@/lib/tenant-context";
import type { Prisma } from "@/generated/prisma/client";
import { deviceLabel, type DeviceStatus } from "./rules";
import type { DeviceDto, DeviceListQuery } from "./schema";

const select = {
  id: true,
  status: true,
  userAgent: true,
  firstSeenAt: true,
  lastSeenAt: true,
  decidedAt: true,
  user: { select: { id: true, name: true, phone: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.DeviceSelect;

function toDto(r: Prisma.DeviceGetPayload<{ select: typeof select }>): DeviceDto {
  return {
    id: r.id,
    status: r.status as DeviceStatus,
    user: r.user,
    ...deviceLabel(r.userAgent),
    userAgent: r.userAgent,
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    decided: r.decidedAt ? { at: r.decidedAt.toISOString(), by: r.decidedBy?.name ?? "" } : null,
  };
}

/** Devices of the company, waiting ones first, then most recently seen. */
export async function listDevices(q: DeviceListQuery): Promise<DeviceDto[]> {
  const rows = await db.device.findMany({
    where: { ...(q.status && { status: q.status }), ...(q.userId && { userId: q.userId }) },
    select,
    orderBy: [{ lastSeenAt: "desc" }],
    take: 500,
  });
  const order: Record<DeviceStatus, number> = { PENDING: 0, ACTIVE: 1, LOCKED: 2, RETIRED: 3 };
  return rows.map(toDto).sort((a, b) => order[a.status] - order[b.status]);
}

/**
 * Makes this the user's one active device (a waiting device, or unlocking a locked one). Their
 * previous active device is retired in the same transaction, so its sessions end.
 */
export async function approveDevice(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<DeviceDto> {
  const before = await db.device.findFirst({
    where: { id },
    select: { userId: true, status: true },
  });
  if (!before) throw new AppError("NOT_FOUND", "Device not found");
  if (before.status === "ACTIVE") {
    throw new AppError("CONFLICT", "This device is already active", { reason: "already_active" });
  }
  const retired = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${before.userId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const old = await tx.device.findMany({
      where: { userId: before.userId, status: "ACTIVE", id: { not: id } },
      select: { id: true },
    });
    await tx.device.updateMany({
      where: { id: { in: old.map((o) => o.id) } },
      data: { status: "RETIRED", decidedById: actor.id, decidedAt: new Date() },
    });
    await tx.device.update({
      where: { id },
      data: { status: "ACTIVE", decidedById: actor.id, decidedAt: new Date() },
    });
    return old.map((o) => o.id);
  });
  await audit(actor, meta, {
    entity: "Device",
    entityId: id,
    action: "device.approve",
    before: { status: before.status },
    after: { status: "ACTIVE", userId: before.userId, retired },
  });
  return toDto(await db.device.findFirstOrThrow({ where: { id }, select }));
}

/** Remote lock: the device's sessions end on their next request and the app wipes its data. */
export async function lockDevice(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<DeviceDto> {
  const before = await db.device.findFirst({
    where: { id },
    select: { userId: true, status: true },
  });
  if (!before) throw new AppError("NOT_FOUND", "Device not found");
  const moved = await db.device.updateMany({
    where: { id, status: { not: "LOCKED" } },
    data: { status: "LOCKED", decidedById: actor.id, decidedAt: new Date() },
  });
  if (!moved.count) {
    throw new AppError("CONFLICT", "This device is already locked", { reason: "already_locked" });
  }
  await audit(actor, meta, {
    entity: "Device",
    entityId: id,
    action: "device.lock",
    before: { status: before.status },
    after: { status: "LOCKED", userId: before.userId },
  });
  return toDto(await db.device.findFirstOrThrow({ where: { id }, select }));
}
