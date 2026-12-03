"use client";

import { CheckCircle2, CloudUpload, LogIn, Stethoscope, Store } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { LatLng } from "@/lib/geo";
import { flush } from "@/lib/offline/engine";
import { useOfflineDoctors, useOfflineToday, useOnline, useSyncMeta } from "@/lib/offline/hooks";
import { enqueue, newOpId, nowIso, type OutboxLabel } from "@/lib/offline/outbox";
import { DoctorSearch } from "@/modules/mpo/components/doctor-search";
import { evaluateFix, nearest, type Fix } from "../rules";
import { LocateSheet } from "./locate-sheet";
import { deviceId } from "./use-best-fix";
import { useVisits, type LocalVisit } from "./use-visits";
import { VisitReport } from "./visit-report";

type Target =
  | {
      mode: "in";
      label: OutboxLabel;
      places: LatLng[];
      doctorId?: string;
      pharmacyId?: string;
      planItemId?: string;
    }
  | { mode: "out"; visit: LocalVisit; places: LatLng[] };

/**
 * Visit tab. Every action is queued on the phone first and synced by the engine, so check-in,
 * report and check-out work the same with or without signal.
 */
export function VisitPanel({ userId }: { userId: string }) {
  const t = useTranslations("dcr");
  const format = useFormatter();
  const online = useOnline();
  const { visits, open, visitedPlanItems } = useVisits(userId);
  const { data: plan } = useOfflineToday();
  const { data: doctors } = useOfflineDoctors();
  const { data: meta } = useSyncMeta();
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const rules = meta?.rules ?? null;

  const chambersOf = (doctorId: string): LatLng[] =>
    doctors?.find((d) => d.id === doctorId)?.chambers.map((c) => ({ lat: c.lat, lng: c.lng })) ??
    [];
  const time = (iso: string) => format.dateTime(new Date(iso), { timeStyle: "short" });

  const confirm = async (fix: Fix) => {
    if (!target) return;
    setBusy(true);
    try {
      const at = nowIso();
      const position = { lat: fix.lat, lng: fix.lng, accuracyM: fix.accuracyM };
      if (target.mode === "in") {
        const visit = crypto.randomUUID();
        const place = nearest(fix, target.places);
        const estimate = place && rules ? evaluateFix(fix, place, rules) : null;
        await enqueue({
          userId,
          visit,
          label: {
            ...target.label,
            estimate: estimate
              ? { valid: estimate.valid, distanceM: estimate.distanceM }
              : undefined,
          },
          op: {
            opId: newOpId(),
            type: "dcr.check_in",
            at,
            payload: {
              clientUuid: visit,
              doctorId: target.doctorId,
              pharmacyId: target.pharmacyId,
              planItemId: target.planItemId,
              deviceId: deviceId(),
              ...position,
            },
          },
        });
      } else {
        const { visit, label } = target.visit;
        await enqueue({
          userId,
          visit,
          label,
          op: { opId: newOpId(), type: "dcr.check_out", at, payload: { visit, ...position } },
        });
      }
      setTarget(null);
      void flush(userId);
    } finally {
      setBusy(false);
    }
  };

  const startIn = (t: Omit<Extract<Target, { mode: "in" }>, "mode">) =>
    setTarget({ ...t, mode: "in" });

  return (
    <div className="flex flex-col gap-4">
      {!online && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t("offlineQueued")}
        </p>
      )}

      {open && (
        <section className="border-brand-600 flex flex-col gap-3 rounded-lg border-2 bg-white p-4">
          <p className="text-brand-700 text-xs font-semibold uppercase">{t("visiting")}</p>
          <p className="text-lg font-semibold text-slate-900">{open.label.name}</p>
          <p className="text-sm text-slate-600">
            {open.label.place && `${open.label.place} · `}
            {t("since", { time: time(open.checkInAt) })}
          </p>
          <Verdict visit={open} />
          <VisitReport
            userId={userId}
            visit={open}
            onCheckOut={() => {
              const places = open.label.kind === "DOCTOR" ? chambersOf(open.label.targetId) : [];
              setTarget({ mode: "out", visit: open, places });
            }}
          />
        </section>
      )}

      {!open && plan && plan.items.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("fromPlan")}</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {plan.items.map((item) => {
              const Icon = item.kind === "DOCTOR" ? Stethoscope : Store;
              return (
                <li key={item.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                  <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                    {item.name}
                  </span>
                  {visitedPlanItems.has(item.id) ? (
                    <CheckCircle2 className="text-brand-600 size-5" aria-label={t("visited")} />
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        startIn({
                          label: {
                            kind: item.kind,
                            targetId: item.targetId,
                            name: item.name,
                            place: item.detail,
                          },
                          planItemId: item.id,
                          ...(item.kind === "DOCTOR"
                            ? { doctorId: item.targetId, places: chambersOf(item.targetId) }
                            : {
                                pharmacyId: item.targetId,
                                places:
                                  item.lat !== null && item.lng !== null
                                    ? [{ lat: item.lat, lng: item.lng }]
                                    : [],
                              }),
                        })
                      }
                    >
                      <LogIn className="size-4" aria-hidden />
                      {t("checkIn")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!open && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("anyDoctor")}</h2>
          <DoctorSearch
            onCheckIn={(d) =>
              startIn({
                label: { kind: "DOCTOR", targetId: d.id, name: d.name },
                doctorId: d.id,
                places: d.chambers.map((c) => ({ lat: c.lat, lng: c.lng })),
              })
            }
          />
        </section>
      )}

      {visits.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("todayVisits")}</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {visits.map((v) => (
              <li key={v.visit} className="flex flex-col gap-1 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="flex-1 truncate font-medium text-slate-900">{v.label.name}</span>
                  <span className="font-mono text-xs text-slate-500">
                    {time(v.checkInAt)}
                    {v.checkOutAt && `–${time(v.checkOutAt)}`}
                  </span>
                </div>
                <Verdict visit={v} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {target && (
        <LocateSheet
          mode={target.mode}
          name={target.mode === "in" ? target.label.name : target.visit.label.name}
          places={target.places}
          rules={rules}
          busy={busy}
          error={null}
          onConfirm={(fix) => void confirm(fix)}
          onClose={() => setTarget(null)}
        />
      )}
    </div>
  );
}

/** Server verdict when synced; the phone's estimate (marked as such) while waiting; conflicts link out. */
function Verdict({ visit }: { visit: LocalVisit }) {
  const t = useTranslations("dcr");
  const s = visit.server;
  const c = s?.flags.checkIn;
  const signals = s
    ? [
        (c?.zeroAccuracy || s.flags.checkOut?.zeroAccuracy) && t("signals.zeroAccuracy"),
        (c?.repeatedCoordsOf ||
          s.flags.checkOut?.repeatedCoordsOf ||
          s.flags.checkOut?.sameAsCheckIn) &&
          t("signals.repeatedCoords"),
      ].filter((x): x is string => Boolean(x))
    : [];
  const estimate = visit.label.estimate;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {s ? (
        <>
          <Badge tone={s.valid ? "brand" : "danger"}>{t(s.valid ? "valid" : "invalid")}</Badge>
          {s.distanceM !== null && (
            <span className="text-slate-500">{t("metersAway", { distance: s.distanceM })}</span>
          )}
          {!s.valid &&
            c?.reasons.map((r) => (
              <span key={r} className="text-red-700">
                {r === "OUTSIDE_RADIUS"
                  ? t("reasons.OUTSIDE_RADIUS", {
                      distance: s.distanceM ?? 0,
                      radius: s.rules.radiusM,
                    })
                  : t("reasons.LOW_ACCURACY", {
                      accuracy: Math.round(c.accuracyM),
                      limit: s.rules.maxAccuracyM,
                    })}
              </span>
            ))}
        </>
      ) : (
        estimate && (
          <span className="text-slate-500">
            {t(estimate.valid ? "estimateValid" : "estimateInvalid", {
              distance: estimate.distanceM ?? 0,
            })}
          </span>
        )
      )}
      {visit.pending && (
        <Badge>
          <CloudUpload className="mr-1 size-3" aria-hidden />
          {t("waitingToSync")}
        </Badge>
      )}
      {visit.conflict && (
        <Link href="/m/sync" className="text-red-700 underline">
          {t("notAccepted")}
        </Link>
      )}
      {signals.map((x) => (
        <Badge key={x} tone="warning">
          {x}
        </Badge>
      ))}
    </div>
  );
}
