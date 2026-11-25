"use client";

import type { ReactNode } from "react";
import { useOnline } from "@/lib/offline/hooks";

/** Renders live (network) cards only when online; offline screens rely on IndexedDB instead. */
export function OnlineOnly({ children }: { children: ReactNode }) {
  return useOnline() ? children : null;
}
