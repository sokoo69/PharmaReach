"use client";

import { AlertTriangle, CheckCircle2, CloudOff, CloudUpload, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useOnline } from "@/lib/offline/hooks";
import { useEngineState } from "@/lib/offline/queue-hooks";
import { cn } from "@/lib/cn";

/** Header status of the write queue; opens the sync screen. Conflicts win over everything else. */
export function SyncChip() {
  const t = useTranslations("sync");
  const online = useOnline();
  const s = useEngineState();
  const [Icon, text, tone] =
    s.conflicts > 0
      ? [AlertTriangle, t("chipConflicts", { count: s.conflicts }), "bg-red-100 text-red-800"]
      : s.syncing
        ? [RefreshCw, t("chipSyncing"), "bg-white/20 text-white"]
        : s.pending > 0
          ? [
              online ? CloudUpload : CloudOff,
              t(online ? "chipPending" : "chipOffline", { count: s.pending }),
              "bg-amber-100 text-amber-900",
            ]
          : [CheckCircle2, t("chipSynced"), "bg-white/15 text-white"];
  return (
    <Link
      href="/m/sync"
      aria-live="polite"
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium",
        tone,
      )}
    >
      <Icon className={cn("size-3.5", s.syncing && "animate-spin")} aria-hidden />
      {text}
    </Link>
  );
}
