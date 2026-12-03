/**
 * The app's device id: random, created once per installed app and kept in localStorage, mirrored
 * into the pr_device cookie so every login path (password, OTP, Google, 2FA) carries it. Logout
 * and remote wipe keep it: it is what identifies this phone, not user data.
 */
import { DEVICE_COOKIE } from "@/modules/devices/rules";

const STORAGE_KEY = "pr-device-id";
const MAX_AGE_SEC = 400 * 24 * 60 * 60; // browsers cap cookies at 400 days; refreshed on each visit

export function deviceId(): string | undefined {
  try {
    let id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(STORAGE_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

/** Writes (or refreshes) the cookie from localStorage. */
export function ensureDeviceCookie(): void {
  const id = deviceId();
  if (!id) return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${DEVICE_COOKIE}=${id}; Max-Age=${MAX_AGE_SEC}; Path=/; SameSite=Lax${secure}`;
}

export const DEVICE_STORAGE_KEY = STORAGE_KEY;
