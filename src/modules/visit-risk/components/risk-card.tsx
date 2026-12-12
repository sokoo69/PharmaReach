"use client";

import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Signal } from "../rules";
import type { RiskStatus, VisitRiskDto } from "../schema";
import { ReviewDialog } from "./review-dialog";

const STATUS_TONE: Record<RiskStatus, "warning" | "brand" | "danger"> = {
  PENDING: "warning",
  GENUINE: "brand",
  FAKE: "danger",
};

/** A signal as one sentence with its figures. */
function useSignalText() {
  const t = useTranslations("visitRisk.signals");
  const minutes = (n: number) =>
    n < 1
      ? t("underMinute")
      : n >= 24 * 60
        ? t("days", { count: Math.round(n / (24 * 60)) })
        : n >= 120
          ? t("hours", { count: Math.round(n / 60) })
          : t("minutes", { count: n });
  return (s: Signal): string => {
    switch (s.kind) {
      case "DISTANCE":
        return t("DISTANCE", { distance: s.distanceM, radius: s.radiusM });
      case "SPEED":
        return t("SPEED", { km: s.km, time: minutes(s.minutes), kmh: s.kmh });
      case "MOCK_LOCATION":
        return t(`MOCK_LOCATION.${s.why}`);
      case "PHOTO_TIME":
        return t(`PHOTO_TIME.${s.why}`, { time: minutes(s.minutes) });
      case "DEVICE":
        return t(`DEVICE.${s.why}`);
    }
  };
}

/** One flagged visit: score, reasons and the decision. `onVisitPage`: shown under the visit itself. */
export function RiskCard({ risk, onVisitPage }: { risk: VisitRiskDto; onVisitPage?: boolean }) {
  const t = useTranslations("visitRisk");
  const format = useFormatter();
  const signalText = useSignalText();
  const [outcome, setOutcome] = useState<"GENUINE" | "FAKE" | null>(null);
  const { visit } = risk;
  const pending = risk.status === "PENDING";
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <header className="flex flex-wrap items-start gap-2">
        {onVisitPage ? (
          <h2 className="flex flex-1 items-center gap-2 text-base font-semibold text-slate-900">
            <ShieldAlert className="size-4 text-amber-600" aria-hidden />
            {t("cardTitle")}
          </h2>
        ) : (
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">
              <Link href={`/dcr/${visit.id}`} className="text-brand-700 hover:underline">
                {visit.target.name}
              </Link>
            </h2>
            <p className="text-slate-600">
              {visit.mpo.name} · {visit.target.territoryCode} ·{" "}
              {format.dateTime(new Date(visit.checkInAt), {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </div>
        )}
        <Badge tone={risk.level === "HIGH" ? "danger" : "warning"}>
          {t(`level.${risk.level}`)} · {t("score", { score: risk.score })}
        </Badge>
        {!pending && <Badge tone={STATUS_TONE[risk.status]}>{t(`status.${risk.status}`)}</Badge>}
      </header>

      <ul className="flex list-disc flex-col gap-1 pl-5 text-slate-700">
        {risk.signals.map((s) => (
          <li key={s.kind}>
            {signalText(s)}
            {s.kind === "SPEED" && (
              <>
                {" "}
                <Link
                  href={`/dcr/${s.fromDcrId}`}
                  className="text-brand-700 whitespace-nowrap hover:underline"
                >
                  {t("previousVisit")}
                </Link>
              </>
            )}
          </li>
        ))}
      </ul>

      {risk.reviewed && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-slate-700">
          {t("reviewedBy", {
            name: risk.reviewed.by,
            date: format.dateTime(new Date(risk.reviewed.at), { dateStyle: "medium" }),
          })}
          {risk.reviewed.note && ` — “${risk.reviewed.note}”`}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {risk.status !== "GENUINE" && (
          <Button size="sm" variant="secondary" onClick={() => setOutcome("GENUINE")}>
            {t(pending ? "markGenuine" : "changeToGenuine")}
          </Button>
        )}
        {risk.status !== "FAKE" && (
          <Button
            size="sm"
            variant={pending ? "danger" : "secondary"}
            onClick={() => setOutcome("FAKE")}
          >
            {t(pending ? "markFake" : "changeToFake")}
          </Button>
        )}
      </div>
      {outcome && <ReviewDialog risk={risk} outcome={outcome} onClose={() => setOutcome(null)} />}
    </article>
  );
}
