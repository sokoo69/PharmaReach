"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { PlanEventDto } from "../schema";

const TONE = {
  SUBMITTED: "warning",
  WITHDRAWN: "neutral",
  APPROVED: "brand",
  REJECTED: "danger",
} as const;

/** Status history, newest first. */
export function HistoryPanel({ history }: { history: PlanEventDto[] }) {
  const t = useTranslations("tourPlans");
  const format = useFormatter();
  if (!history.length) return null;
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <h2 className="text-base font-semibold text-slate-900">{t("history")}</h2>
      <ol className="flex flex-col gap-3">
        {[...history].reverse().map((e) => (
          <li key={`${e.type}-${e.createdAt}`} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={TONE[e.type]}>{t(`events.${e.type}`)}</Badge>
              <span className="text-slate-700">{e.actor}</span>
              <span className="text-xs text-slate-500">
                {format.dateTime(new Date(e.createdAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </span>
            </div>
            {e.comment && (
              <p className="rounded-md bg-slate-50 px-3 py-2 whitespace-pre-line text-slate-700">
                {e.comment}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
