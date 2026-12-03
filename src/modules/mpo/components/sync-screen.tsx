"use client";

import { AlertTriangle, Clock, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { flush } from "@/lib/offline/engine";
import { useOnline } from "@/lib/offline/hooks";
import { discard, retryRecord, type OutboxRecord } from "@/lib/offline/outbox";
import { useEngineState, useOutbox } from "@/lib/offline/queue-hooks";

const KNOWN = [
  "open_visit",
  "visit_closed",
  "visit_missing",
  "clock_ahead",
  "too_old",
  "time_order",
  "plan_item_mismatch",
  "no_location",
  "photo_required",
  "forbidden",
  "not_found",
  "no_stock",
  "insufficient_stock",
  "batch_expired",
  "sample_limit",
  "samples_doctor_only",
  "pharmacy_not_active",
  "no_depot",
  "product_unavailable",
] as const;

/** Waiting writes (with retry timing) and refused ones (with retry / discard). */
export function SyncScreen({ userId }: { userId: string }) {
  const t = useTranslations("sync");
  const format = useFormatter();
  const online = useOnline();
  const s = useEngineState();
  const records = useOutbox(userId);
  const [discarding, setDiscarding] = useState<OutboxRecord | null>(null);
  // A clock for "next try at", refreshed every 30 s (render must not read the time itself).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const conflicts = records.filter((r) => r.status === "conflict");
  const pending = records.filter((r) => r.status === "pending");
  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const what = (r: OutboxRecord) =>
    `${t(`types.${r.op.type.replace(".", "_") as "dcr_check_in"}`)} · ${r.label.name}`;
  const reason = (r: OutboxRecord) => {
    const code = KNOWN.find((k) => k === r.conflict?.code);
    return code ? t(`codes.${code}`) : (r.conflict?.message ?? "");
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
        <div className="flex-1">
          <p className="font-medium text-slate-900">
            {pending.length === 0 && conflicts.length === 0
              ? t("allSynced")
              : t("summary", { pending: pending.length, conflicts: conflicts.length })}
          </p>
          <p className="text-xs text-slate-500">
            {!online
              ? t("offlineNote")
              : s.blockedBy === "server"
                ? t("serverNote")
                : s.lastSyncedAt
                  ? t("lastSynced", {
                      time: format.dateTime(new Date(s.lastSyncedAt), { timeStyle: "short" }),
                    })
                  : ""}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void flush(userId)}
          disabled={!online || pending.length === 0}
          loading={s.syncing}
        >
          <RefreshCw className="size-4" aria-hidden />
          {t("syncNow")}
        </Button>
      </section>

      {conflicts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <AlertTriangle className="size-4 text-red-600" aria-hidden />
            {t("conflictsTitle")}
          </h2>
          <p className="text-sm text-slate-600">{t("conflictsHint")}</p>
          <ul className="flex flex-col gap-2">
            {conflicts.map((r) => (
              <li
                key={r.opId}
                className="flex flex-col gap-2 rounded-lg border border-red-200 bg-white p-3 text-sm"
              >
                <p className="font-medium text-slate-900">{what(r)}</p>
                <p className="text-xs text-slate-500">{when(r.op.at)}</p>
                <p className="text-red-700">{reason(r)}</p>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void retryRecord(r.opId).then(() => flush(userId))}
                  >
                    <RotateCcw className="size-4" aria-hidden />
                    {t("retry")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setDiscarding(r)}>
                    <Trash2 className="size-4" aria-hidden />
                    {t("discard")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("pendingTitle")}</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {pending.map((r) => (
              <li key={r.opId} className="flex flex-col gap-1 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="flex-1 font-medium text-slate-900">{what(r)}</span>
                  {r.attempts > 0 && (
                    <Badge tone="warning">{t("attempts", { count: r.attempts })}</Badge>
                  )}
                </div>
                <span className="text-xs text-slate-500">{when(r.op.at)}</span>
                {r.nextAttemptAt > now && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="size-3" aria-hidden />
                    {t("nextTry", {
                      time: format.dateTime(new Date(r.nextAttemptAt), { timeStyle: "short" }),
                    })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {discarding && (
        <Modal
          open
          size="sm"
          onClose={() => setDiscarding(null)}
          title={t("discardTitle")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDiscarding(null)}>
                {t("keep")}
              </Button>
              <Button
                variant="danger"
                onClick={() => void discard(discarding.opId).then(() => setDiscarding(null))}
              >
                {t("discard")}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-700">{t("discardBody", { what: what(discarding) })}</p>
        </Modal>
      )}
    </div>
  );
}
