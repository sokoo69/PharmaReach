"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { FrequencyWarning } from "../schema";

const PREVIEW = 6;

/** Doctors planned fewer times than their class frequency. Advisory: submitting is still allowed. */
export function WarningsPanel({
  warnings,
  checked,
}: {
  warnings: FrequencyWarning[];
  /** false when the owner has no territory (managers): nothing to check. */
  checked: boolean;
}) {
  const t = useTranslations("tourPlans");
  const [all, setAll] = useState(false);
  if (!checked) return null;

  if (warnings.length === 0) {
    return (
      <p className="text-brand-700 flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
        <CheckCircle2 className="size-4" aria-hidden />
        {t("frequencyOk")}
      </p>
    );
  }
  const shown = all ? warnings : warnings.slice(0, PREVIEW);
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm"
    >
      <h2 className="flex items-center gap-2 font-semibold text-amber-900">
        <AlertTriangle className="size-4" aria-hidden />
        {t("frequencyWarning", { count: warnings.length })}
      </h2>
      <ul className="flex flex-col gap-1 text-amber-900">
        {shown.map((w) => (
          <li key={w.doctorId} className="flex justify-between gap-3">
            <span className="truncate">
              <span className="font-mono text-xs">{w.doctorClass}</span> {w.name}
            </span>
            <span className="shrink-0">
              {t("plannedOf", { planned: w.planned, required: w.required })}
            </span>
          </li>
        ))}
      </ul>
      {warnings.length > PREVIEW && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? t("showLess") : t("showAll", { count: warnings.length })}
        </Button>
      )}
    </section>
  );
}
