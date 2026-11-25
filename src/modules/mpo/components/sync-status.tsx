"use client";

import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useOnline, useSyncMeta } from "@/lib/offline/hooks";
import { syncOffline, type SyncResult } from "@/lib/offline/sync";

/** When the device last saved data for offline use, with a manual "Sync now". */
export function SyncStatus() {
  const t = useTranslations("mpo");
  const format = useFormatter();
  const online = useOnline();
  const { data: meta } = useSyncMeta();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SyncResult["status"] | null>(null);

  const sync = async () => {
    setBusy(true);
    const r = await syncOffline({ force: true });
    setResult(r.status);
    setBusy(false);
  };

  return (
    <section className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-900">
          {meta
            ? t("syncedAt", { when: format.relativeTime(new Date(meta.syncedAt), new Date()) })
            : t("neverSynced")}
        </p>
        <p className="text-xs text-slate-500" aria-live="polite">
          {result === "failed"
            ? t("syncFailed")
            : meta
              ? t("savedCounts", { doctors: meta.counts.doctors, products: meta.counts.products })
              : t("syncHint")}
        </p>
      </div>
      <Button variant="secondary" size="sm" onClick={sync} loading={busy} disabled={!online}>
        <RefreshCw className="size-4" aria-hidden />
        {t("syncNow")}
      </Button>
    </section>
  );
}
