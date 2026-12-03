/**
 * One active device per field user. Pure; unit-tested in rules.test.ts.
 */
import { PERMS } from "@/lib/permissions";

export const DEVICE_STATUSES = ["PENDING", "ACTIVE", "LOCKED", "RETIRED"] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

/** Why a field user cannot use this device (login ?code= and API error reasons). */
export const DEVICE_CODES = ["device_pending", "device_locked", "device_missing"] as const;
export type DeviceCode = (typeof DEVICE_CODES)[number];

/** Cookie holding the app's random device id (also kept in localStorage, see src/lib/device.ts). */
export const DEVICE_COOKIE = "pr_device";

/** Field users (who record visits) are bound to one device; platform admins never are. */
export const isDeviceBound = (u: { permissions: readonly string[]; isSuperAdmin: boolean }) =>
  !u.isSuperAdmin && u.permissions.includes(PERMS.dcr.create);

export type LoginDecision =
  | "allow" // this is the active device
  | "activate" // the user's first device: becomes active without approval
  | "request" // a new (or replaced) device: waits for an admin
  | "wait" // already waiting for an admin
  | "locked";

/**
 * `current`: this device's status for the user (null = never seen). `others`: their other devices.
 * Only a user with no active and no locked device gets a device without approval: once a device
 * was locked, the next one must be approved too.
 */
export function decideLogin(
  current: DeviceStatus | null,
  others: readonly DeviceStatus[],
): LoginDecision {
  if (current === "ACTIVE") return "allow";
  if (current === "LOCKED") return "locked";
  if (current === "PENDING") return "wait";
  const firstDevice = !others.includes("ACTIVE") && !others.includes("LOCKED");
  return firstDevice ? "activate" : "request";
}

/** "Chrome on Android" style label from a user agent, for admins. */
export function deviceLabel(userAgent: string | null): { os: string; browser: string } {
  const ua = userAgent ?? "";
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "";
  const browser = /SamsungBrowser/i.test(ua)
    ? "Samsung Internet"
    : /EdgA?\//i.test(ua)
      ? "Edge"
      : /Firefox|FxiOS/i.test(ua)
        ? "Firefox"
        : /Chrome|CriOS/i.test(ua)
          ? "Chrome"
          : /Safari/i.test(ua)
            ? "Safari"
            : "";
  return { os, browser };
}
