// Auth runs before a tenant is known, so devices are read and written with the unscoped client.
import { cookies } from "next/headers";
import { audit } from "@/lib/audit";
import { hmac } from "@/lib/crypto";
import { db, unscopedDb } from "@/lib/db";
import { PERMS } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { notify } from "@/modules/notifications/notify";
import { usersWithPermission } from "@/modules/notifications/recipients";
import { DEVICE_COOKIE, decideLogin, type DeviceStatus } from "./rules";

export type DeviceCheck =
  { status: "ok"; deviceKey: string } | { status: "pending" | "locked" | "missing" };

const DEVICE_ID = /^[A-Za-z0-9-]{16,64}$/;

/** The stored key for the raw id the app sends; null when the id is missing or malformed. */
export const deviceKeyOf = (rawId: string | null | undefined): string | null =>
  rawId && DEVICE_ID.test(rawId) ? hmac(`device:${rawId}`) : null;

/** The device id cookie of the current request (login forms, Google callback). */
export async function deviceIdFromCookie(): Promise<string | null> {
  return (await cookies()).get(DEVICE_COOKIE)?.value ?? null;
}

/**
 * At login of a device-bound user: the active device gets in; the user's first device becomes
 * active; any other device is recorded as PENDING for an admin. Runs under a lock on the user, so
 * two first logins at once cannot both become active.
 */
export async function registerLoginDevice(input: {
  userId: string;
  tenantId: string;
  rawId: string | null;
  userAgent: string | null;
  ip: string;
}): Promise<DeviceCheck> {
  const deviceKey = deviceKeyOf(input.rawId);
  if (!deviceKey) return { status: "missing" };
  const userAgent = input.userAgent?.slice(0, 300) ?? null;
  const { decision, id } = await unscopedDb.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${input.userId} AND "tenantId" = ${input.tenantId} FOR UPDATE`;
    const devices = await tx.device.findMany({
      where: { userId: input.userId },
      select: { id: true, deviceKey: true, status: true },
    });
    const current = devices.find((d) => d.deviceKey === deviceKey) ?? null;
    const decision = decideLogin(
      (current?.status as DeviceStatus | undefined) ?? null,
      devices.filter((d) => d !== current).map((d) => d.status as DeviceStatus),
    );
    const status = { allow: "ACTIVE", activate: "ACTIVE", request: "PENDING" }[
      decision as "allow" | "activate" | "request"
    ] as DeviceStatus | undefined;
    if (!status) {
      if (current) {
        await tx.device.update({ where: { id: current.id }, data: { lastSeenAt: new Date() } });
      }
      return { decision, id: current?.id ?? null };
    }
    const row = current
      ? await tx.device.update({
          where: { id: current.id },
          data: { status, lastSeenAt: new Date(), userAgent },
          select: { id: true },
        })
      : await tx.device.create({
          data: { tenantId: input.tenantId, userId: input.userId, deviceKey, status, userAgent },
          select: { id: true },
        });
    return { decision, id: row.id };
  });
  if (decision === "activate" || decision === "request") {
    await audit(
      { id: input.userId, tenantId: input.tenantId },
      { ip: input.ip, userAgent },
      {
        entity: "Device",
        entityId: id ?? input.userId,
        action: decision === "activate" ? "device.activate_first" : "device.request",
        after: { userAgent },
      },
    );
  }
  if (decision === "request") {
    await runWithTenant(input.tenantId, async () => {
      const owner = await db.user.findFirst({
        where: { id: input.userId },
        select: { name: true },
      });
      await notify({
        type: "device.requested",
        to: () => usersWithPermission(PERMS.user.update),
        params: { name: owner?.name ?? "" },
        actorId: input.userId,
      });
    });
  }
  if (decision === "allow" || decision === "activate") return { status: "ok", deviceKey };
  return { status: decision === "locked" ? "locked" : "pending" };
}

/** Status of a session's device right now (null = unknown device). */
export async function deviceStatus(
  userId: string,
  deviceKey: string | null | undefined,
): Promise<DeviceStatus | null> {
  if (!deviceKey) return null;
  const d = await unscopedDb.device.findUnique({
    where: { userId_deviceKey: { userId, deviceKey } },
    select: { status: true },
  });
  return (d?.status as DeviceStatus | undefined) ?? null;
}
