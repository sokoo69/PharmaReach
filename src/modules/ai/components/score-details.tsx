"use client";

import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Num } from "@/components/ui/num";
import { languageOf } from "@/lib/i18n/config";
import { FACTOR_KEYS, FACTOR_MAX, type PotentialDto } from "../schema";

/** The score with how it was reached: the points of each part and, once written, the LLM's note. */
export function ScoreDetails({ doctor }: { doctor: PotentialDto }) {
  const t = useTranslations("ai");
  const language = languageOf(useLocale());
  const { factors, explanation } = doctor;
  const facts = {
    class: t("fact.class", { value: factors.class.value }),
    orders:
      factors.orders.ahead === null
        ? t("fact.noOrders")
        : t("fact.orders", { pct: factors.orders.ahead }),
    response:
      factors.response.positive + factors.response.neutral + factors.response.negative === 0
        ? t("fact.noResponse")
        : t("fact.response", {
            positive: factors.response.positive,
            neutral: factors.response.neutral,
            negative: factors.response.negative,
          }),
    access: t("fact.access", {
      visits: factors.access.visits,
      expected: factors.access.expected,
    }),
  };
  return (
    <details className="group">
      <summary className="text-brand-700 flex min-h-11 cursor-pointer list-none items-center gap-1 text-xs font-medium [&::-webkit-details-marker]:hidden">
        {t("scoreOf", { score: doctor.score })}
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="flex flex-col gap-3 rounded-md bg-slate-50 p-3">
        {explanation && (
          <p className="text-slate-800">
            {explanation[language]}
            <span className="mt-1 block text-xs text-slate-500">{t("writtenByAi")}</span>
          </p>
        )}
        <dl className="flex flex-col gap-2.5">
          {FACTOR_KEYS.map((key) => (
            <div key={key}>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="font-medium text-slate-700">{t(`factor.${key}`)}</dt>
                <dd className="text-xs text-slate-600 tabular-nums">
                  {t("points", { points: factors[key].points, max: FACTOR_MAX[key] })}
                </dd>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden>
                <div
                  className="bg-brand-600 h-full rounded-full"
                  style={{ width: `${(factors[key].points / FACTOR_MAX[key]) * 100}%` }}
                />
              </div>
              <dd className="mt-1 text-xs text-slate-500">{facts[key]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  );
}

export function ScoreBadge({ score }: { score: number }) {
  const t = useTranslations("ai");
  return (
    <div className="flex w-12 shrink-0 flex-col items-center">
      <span className="text-brand-700 text-xl leading-6 font-semibold tabular-nums">
        <Num value={score} />
      </span>
      <span className="text-[11px] text-slate-500">{t("score")}</span>
    </div>
  );
}
