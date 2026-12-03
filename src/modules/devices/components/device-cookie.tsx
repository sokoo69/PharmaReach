"use client";

import { useEffect } from "react";
import { ensureDeviceCookie } from "@/lib/device";

/** Puts this phone's device id in a cookie before any login form is sent. Renders nothing. */
export function DeviceCookie() {
  useEffect(ensureDeviceCookie, []);
  return null;
}
