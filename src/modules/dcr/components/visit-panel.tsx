"use client";

import { CheckCircle2, LogIn, Stethoscope, Store } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { LatLng } from "@/lib/geo";
import { useOfflineDoctors, useOfflineToday, useOnline, useSyncMeta } from "@/lib/offline/hooks";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { DoctorSearch } from "@/modules/mpo/components/doctor-search";
import { useCheckInMutation, useCheckOutMutation, useGetTodayVisitsQuery } from "../api";
import type { Fix } from "../rules";
import type { VisitDto } from "../schema";
import { LocateSheet } from "./locate-sheet";
import { VisitReport } from "./visit-report";
import { deviceId } from "./use-best-fix";

type Target =
  | {
      mode: "in";
      name: string;
      places: LatLng[];
      doctorId?: string;
      pharmacyId?: string;
      planItemId?: string;
      clientUuid: string;
    }
  | { mode: "out"; name: string; places: LatLng[]; visitId: string };

const REASONS = ["open_visit", "no_location", "plan_item_mismatch", "photo_required"] as const;

/** Visit tab: open visit with check-out, today's plan to check in from, doctor search, today's visits. */
export function VisitPanel() {
  const t = useTranslations("dcr");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const online = useOnline();
  const { data: today } = useGetTodayVisitsQuery(undefined, { skip: !online });
  const { data: plan } = useOfflineToday();
  const { data: doctors } = useOfflineDoctors();
  const { data: meta } = useSyncMeta();
  const [target, setTarget] = useState<Target | null>(null);
  const [checkIn, inState] = useCheckInMutation();
  const [checkOut, outState] = useCheckOutMutation();

  const chambersOf = (doctorId: string): LatLng[] =>
    doctors?.find((d) => d.id === doctorId)?.chambers.map((c) => ({ lat: c.lat, lng: c.lng })) ??
    [];
  const visitedItems = new Set((today?.visits ?? []).map((v) => v.planItemId).filter(Boolean));
  const open = today?.open ?? null;
  const time = (iso: string) => format.dateTime(new Date(iso), { timeStyle: "short" });

  const failure = (err: unknown) => {
    if (!err) return null;
    const reason = isApiQueryError(err)
      ? (err.data as { details?: { reason?: string } }).details?.reason
      : undefined;
    const known = REASONS.find((r) => r === reason);
    return known ? t(`errors.${known}`) : errorMessage(err);
  };

  const confirm = async (fix: Fix) => {
    if (!target) return;
    const body = { lat: fix.lat, lng: fix.lng, accuracyM: fix.accuracyM };
    const result =
      target.mode === "in"
        ? await checkIn({
            ...body,
            clientUuid: target.clientUuid,
            doctorId: target.doctorId,
            pharmacyId: target.pharmacyId,
            planItemId: target.planItemId,
            deviceId: deviceId(),
          })
        : await checkOut({ id: target.visitId, body });
    if ("data" in result) setTarget(null);
  };

  const startIn = (t: Omit<Extract<Target, { mode: "in" }>, "mode" | "clientUuid">) => {
    inState.reset();
    setTarget({ ...t, mode: "in", clientUuid: crypto.randomUUID() });
  };

  if (!online) {
    return (
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {t("needsInternet")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {open && (
        <section className="border-brand-600 flex flex-col gap-3 rounded-lg border-2 bg-white p-4">
          <p className="text-brand-700 text-xs font-semibold uppercase">{t("visiting")}</p>
          <p className="text-lg font-semibold text-slate-900">{open.target.name}</p>
          <p className="text-sm text-slate-600">
            {open.target.place && `${open.target.place} · `}
            {t("since", { time: time(open.checkInAt) })}
          </p>
          <VisitVerdict visit={open} />
          {/* The report (products, feedback, notes, photo) is saved before checking out. */}
          <VisitReport
            visitId={open.id}
            onCheckOut={() => {
              outState.reset();
              const places = open.target.kind === "DOCTOR" ? chambersOf(open.target.id) : [];
              setTarget({ mode: "out", name: open.target.name, places, visitId: open.id });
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
              const done = visitedItems.has(item.id);
              return (
                <li key={item.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                  <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                    {item.name}
                  </span>
                  {done ? (
                    <CheckCircle2 className="text-brand-600 size-5" aria-label={t("visited")} />
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        startIn({
                          name: item.name,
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
                name: d.name,
                doctorId: d.id,
                places: d.chambers.map((c) => ({ lat: c.lat, lng: c.lng })),
              })
            }
          />
        </section>
      )}

      {(today?.visits.length ?? 0) > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("todayVisits")}</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {today!.visits.map((v) => (
              <li key={v.id} className="flex flex-col gap-1 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="flex-1 truncate font-medium text-slate-900">
                    {v.target.name}
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    {time(v.checkInAt)}
                    {v.checkOutAt && `–${time(v.checkOutAt)}`}
                  </span>
                </div>
                <VisitVerdict visit={v} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {target && (
        <LocateSheet
          mode={target.mode}
          name={target.name}
          places={target.places}
          rules={meta?.rules ?? null}
          busy={inState.isLoading || outState.isLoading}
          error={failure(target.mode === "in" ? inState.error : outState.error)}
          onConfirm={confirm}
          onClose={() => setTarget(null)}
        />
      )}
    </div>
  );
}

/** Valid / invalid with the reason in words, plus any mock-location signal. */
function VisitVerdict({ visit }: { visit: VisitDto }) {
  const t = useTranslations("dcr");
  const c = visit.flags.checkIn;
  const signals = [
    (c.zeroAccuracy || visit.flags.checkOut?.zeroAccuracy) && t("signals.zeroAccuracy"),
    (c.repeatedCoordsOf ||
      visit.flags.checkOut?.repeatedCoordsOf ||
      visit.flags.checkOut?.sameAsCheckIn) &&
      t("signals.repeatedCoords"),
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <Badge tone={visit.valid ? "brand" : "danger"}>{t(visit.valid ? "valid" : "invalid")}</Badge>
      {visit.distanceM !== null && (
        <span className="text-slate-500">{t("metersAway", { distance: visit.distanceM })}</span>
      )}
      {!visit.valid &&
        c.reasons.map((r) => (
          <span key={r} className="text-red-700">
            {r === "OUTSIDE_RADIUS"
              ? t("reasons.OUTSIDE_RADIUS", {
                  distance: visit.distanceM ?? 0,
                  radius: visit.rules.radiusM,
                })
              : t("reasons.LOW_ACCURACY", {
                  accuracy: Math.round(c.accuracyM),
                  limit: visit.rules.maxAccuracyM,
                })}
          </span>
        ))}
      {signals.map((s) => (
        <Badge key={s as string} tone="warning">
          {s}
        </Badge>
      ))}
    </div>
  );
}
