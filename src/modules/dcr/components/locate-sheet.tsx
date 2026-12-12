"use client";

import { AlertTriangle, CheckCircle2, LocateFixed } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { LatLng } from "@/lib/geo";
import { evaluateFix, nearest, type Fix, type GpsRules } from "../rules";
import { useBestFix } from "./use-best-fix";

type Props = {
  mode: "in" | "out";
  /** Who is being visited, for the title. */
  name: string;
  /** Known locations of the target (doctor chambers or the pharmacy); empty when unknown offline. */
  places: readonly LatLng[];
  /** Company rules from the last sync; null hides the preview (the server still decides). */
  rules: GpsRules | null;
  busy: boolean;
  error: string | null;
  onConfirm: (fix: Fix) => void;
  onClose: () => void;
};

/**
 * Locates the phone and previews the result before confirming: distance to the nearest known
 * place and whether the visit will count. The server makes the final decision.
 */
export function LocateSheet({ mode, name, places, rules, busy, error, onConfirm, onClose }: Props) {
  const t = useTranslations("dcr");
  const tCommon = useTranslations("common");
  const { fix, error: locateError } = useBestFix();
  const place = fix ? nearest(fix, places) : null;
  const preview = fix && place && rules ? evaluateFix(fix, place, rules) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={t(mode === "in" ? "checkInTitle" : "checkOutTitle", { name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button size="lg" onClick={() => fix && onConfirm(fix)} disabled={!fix} loading={busy}>
            <LocateFixed className="size-4" aria-hidden />
            {t(mode === "in" ? "confirmCheckIn" : "confirmCheckOut")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm" aria-live="polite">
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {error}
          </p>
        )}
        {locateError ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {t(`locate.${locateError}`)}
          </p>
        ) : !fix ? (
          <p className="flex items-center gap-2 text-slate-600">
            <LocateFixed className="size-4 animate-pulse" aria-hidden />
            {t("locating")}
          </p>
        ) : (
          <dl className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-md bg-slate-50 px-2 py-3">
              <dd className="text-xl font-semibold text-slate-900">
                {tCommon("accuracyMeters", { n: Math.round(fix.accuracyM) })}
              </dd>
              <dt className="text-xs text-slate-600">{t("accuracy")}</dt>
            </div>
            <div className="rounded-md bg-slate-50 px-2 py-3">
              <dd className="text-xl font-semibold text-slate-900">
                {preview ? tCommon("meters", { n: preview.distanceM }) : "—"}
              </dd>
              <dt className="text-xs text-slate-600">{t("distance")}</dt>
            </div>
          </dl>
        )}
        {fix &&
          preview &&
          mode === "in" &&
          (preview.valid ? (
            <p className="text-brand-700 flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4" aria-hidden />
              {t("willCount")}
            </p>
          ) : (
            <div className="flex flex-col gap-1 rounded-md bg-amber-50 px-3 py-2 text-amber-900">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangle className="size-4" aria-hidden />
                {t("willNotCount")}
              </p>
              {preview.reasons.includes("OUTSIDE_RADIUS") && (
                <p>
                  {t("reasons.OUTSIDE_RADIUS", {
                    distance: preview.distanceM,
                    radius: rules!.radiusM,
                  })}
                </p>
              )}
              {preview.reasons.includes("LOW_ACCURACY") && (
                <p>
                  {t("reasons.LOW_ACCURACY", {
                    accuracy: Math.round(fix.accuracyM),
                    limit: rules!.maxAccuracyM,
                  })}
                </p>
              )}
              <p className="text-xs">{t("waitHint")}</p>
            </div>
          ))}
        {fix && !preview && <p className="text-xs text-slate-500">{t("noPreview")}</p>}
      </div>
    </Modal>
  );
}
