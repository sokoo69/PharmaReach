"use client";

import { DEVICE_CODES, type DeviceCode } from "@/modules/devices/rules";
import { wipeLocalData } from "./sync";

/** The device reason of an API error body ({ error: { details: { reason } } }), if any. */
export function deviceReasonOf(body: unknown): DeviceCode | null {
  const reason = (body as { error?: { details?: { reason?: unknown } } } | null)?.error?.details
    ?.reason;
  return DEVICE_CODES.find((c) => c === reason) ?? null;
}

let running = false;

/**
 * The server says this phone may not be used now. Locked remotely (lost or stolen phone): wipe
 * everything stored for the user, unsynced writes included. Otherwise (session from before the
 * device rule, or another device approved): sign out only, so unsynced visits survive and sync
 * after the next login on an approved device. Runs once even when several requests fail together.
 */
export async function handleDeviceRevoked(reason: DeviceCode): Promise<void> {
  if (running) return;
  running = true;
  if (reason === "device_locked") await wipeLocalData().catch(() => undefined);
  // Loaded here, not at the top: keeps the auth server action out of the offline engine bundle.
  const { logoutAction } = await import("@/modules/auth/actions");
  await logoutAction(reason);
  // Full reload on purpose: no in-memory user state survives (runs if the action did not navigate).
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  location.assign(`/login?code=${reason}`);
}
