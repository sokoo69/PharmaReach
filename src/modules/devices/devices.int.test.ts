/**
 * One active device per field user, against the real database (npm run test:int).
 * Throwaway tenant; everything it creates is removed afterwards.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { unscopedDb } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { createUser } from "@/modules/users/account-service";
import { deviceKeyOf, deviceStatus, registerLoginDevice } from "./login";
import { approveDevice, listDevices, lockDevice } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const PHONE_UA =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile";
let tenantId = "";
let admin: SessionUser;
let mpoId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const phoneA = randomUUID();
const phoneB = randomUUID();
const login = (rawId: string | null) =>
  registerLoginDevice({ userId: mpoId, tenantId, rawId, userAgent: PHONE_UA, ip: "127.0.0.1" });
const idOf = async (rawId: string) =>
  (
    await unscopedDb.device.findUniqueOrThrow({
      where: { userId_deviceKey: { userId: mpoId, deviceKey: deviceKeyOf(rawId)! } },
      select: { id: true },
    })
  ).id;

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Device test", slug: `device-test-${Date.now()}` },
    })
  ).id;
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = { id: someone.id, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
  mpoId = await inTenant(
    async () =>
      (
        await createUser(
          admin,
          {
            name: "Device MPO",
            email: null,
            phone: `+88018${String(Date.now()).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id,
  );
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  await unscopedDb.device.deleteMany({ where: w });
  await unscopedDb.auditLog.deleteMany({ where: w });
  await unscopedDb.user.deleteMany({ where: w });
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("one active device per field user", () => {
  it("refuses a login without a device id", async () => {
    expect(await login(null)).toEqual({ status: "missing" });
    expect(await login("not ok!")).toEqual({ status: "missing" });
  });

  it("activates the first phone, and lets it in again", async () => {
    expect(await login(phoneA)).toMatchObject({ status: "ok" });
    expect(await login(phoneA)).toMatchObject({ status: "ok" });
    expect(await deviceStatus(mpoId, deviceKeyOf(phoneA))).toBe("ACTIVE");
  });

  it("holds a second phone for admin approval; approving it retires the first", async () => {
    expect(await login(phoneB)).toEqual({ status: "pending" });
    expect(await login(phoneB)).toEqual({ status: "pending" });
    const waiting = await inTenant(() => listDevices({ status: "PENDING" }));
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ os: "Android", browser: "Chrome", user: { id: mpoId } });

    await inTenant(() => approveDevice(admin, waiting[0].id, meta));
    expect(await deviceStatus(mpoId, deviceKeyOf(phoneB))).toBe("ACTIVE");
    expect(await deviceStatus(mpoId, deviceKeyOf(phoneA))).toBe("RETIRED");
    // The old phone is now a new request, not let back in.
    expect(await login(phoneA)).toEqual({ status: "pending" });
  });

  it("locks a phone remotely; the next phone needs approval even with none active", async () => {
    const b = await idOf(phoneB);
    await inTenant(() => lockDevice(admin, b, meta));
    expect(await deviceStatus(mpoId, deviceKeyOf(phoneB))).toBe("LOCKED");
    expect(await login(phoneB)).toEqual({ status: "locked" });
    const third = randomUUID();
    expect(await login(third)).toEqual({ status: "pending" });
    const audit = await unscopedDb.auditLog.findMany({
      where: { tenantId, entity: "Device", action: { in: ["device.approve", "device.lock"] } },
      select: { action: true },
    });
    expect(audit.map((a) => a.action).sort()).toEqual(["device.approve", "device.lock"]);
  });

  it("never has two active devices, even if the app's rule is bypassed", async () => {
    const pending = await idOf(phoneA);
    await inTenant(() => approveDevice(admin, pending, meta));
    const otherPending = (await inTenant(() => listDevices({ status: "PENDING" })))[0];
    await expect(
      unscopedDb.device.update({ where: { id: otherPending.id }, data: { status: "ACTIVE" } }),
    ).rejects.toThrow();
    expect(await inTenant(() => listDevices({ status: "ACTIVE" }))).toHaveLength(1);
  });
});
