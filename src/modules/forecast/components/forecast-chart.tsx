"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useDates } from "@/lib/i18n/use-dates";
import type { ForecastDto } from "../schema";

type Bar = { month: string; sold: number | null; forecast: number | null };

/** A round step that splits the axis into 2 to 5 parts. */
function axis(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

const HATCH = {
  backgroundImage:
    "repeating-linear-gradient(45deg, var(--color-brand-500) 0 2px, var(--color-brand-50) 2px 6px)",
};

/** Sales of the last twelve months and the three forecast ones, all territories together. */
export function ForecastChart({ data }: { data: ForecastDto }) {
  const t = useTranslations("forecast");
  const format = useFormatter();
  const dates = useDates();
  const [active, setActive] = useState<string | null>(null);
  const bars: Bar[] = [
    ...data.history.map((h) => ({ month: h.month, sold: Number(h.value), forecast: null })),
    ...data.months.map((month, i) => ({
      month,
      sold: i ? null : Number(data.total.soFar),
      forecast: Number(data.total.next[i]),
    })),
  ];
  const ticks = axis(Math.max(...bars.map((b) => Math.max(b.sold ?? 0, b.forecast ?? 0))));
  const top = ticks[ticks.length - 1] || 1;
  const height = (v: number) => `${(Math.max(0, v) / top) * 100}%`;
  const money = (v: number) =>
    format.number(v, { style: "currency", currency: "BDT", maximumFractionDigits: 0 });

  return (
    <figure className="rounded-lg border border-slate-200 bg-white p-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <span className="font-medium text-slate-900">{t("chartTitle")}</span>
        <span className="flex gap-4 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="bg-brand-600 size-3 rounded-sm" aria-hidden />
            {t("sold")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm" style={HATCH} aria-hidden />
            {t("forecast")}
          </span>
        </span>
      </figcaption>
      <div className="mt-4 overflow-x-auto pt-2 pb-1">
        <div className="relative ml-16 h-56 min-w-[36rem]">
          {ticks.map((v) => (
            <div
              key={v}
              className="absolute inset-x-0 border-t border-slate-200"
              style={{ bottom: height(v) }}
              aria-hidden
            >
              <span className="absolute -top-2 -left-16 w-14 text-right text-xs text-slate-500 tabular-nums">
                {format.number(v, { notation: "compact", maximumFractionDigits: 1 })}
              </span>
            </div>
          ))}
          <ul className="absolute inset-0 flex">
            {bars.map((b, i) => {
              const lines = [
                b.sold !== null && {
                  key: "sold",
                  label: t(b.forecast ? "soFar" : "sold"),
                  v: b.sold,
                },
                b.forecast !== null && { key: "forecast", label: t("forecast"), v: b.forecast },
              ].filter((l) => l !== false);
              const on = active === b.month;
              return (
                <li
                  key={b.month}
                  tabIndex={0}
                  aria-label={`${dates.monthYear(b.month)}: ${lines
                    .map((l) => `${l.label} ${money(l.v)}`)
                    .join(", ")}`}
                  onPointerEnter={() => setActive(b.month)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(b.month)}
                  onBlur={() => setActive(null)}
                  className="focus-visible:outline-brand-600 relative flex flex-1 items-end justify-center rounded-sm"
                >
                  <span
                    className={cn(
                      "relative h-full w-6 transition-opacity",
                      active && !on && "opacity-50",
                    )}
                  >
                    {b.forecast !== null && (
                      <span
                        className="absolute inset-x-0 bottom-0 rounded-t"
                        style={{ ...HATCH, height: height(b.forecast) }}
                      />
                    )}
                    {b.sold !== null && (
                      <span
                        className="bg-brand-600 absolute inset-x-0 bottom-0 rounded-t"
                        style={{ height: height(b.sold) }}
                      />
                    )}
                  </span>
                  {on && (
                    <span
                      role="presentation"
                      className={cn(
                        "pointer-events-none absolute top-0 z-10 flex flex-col gap-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs whitespace-nowrap shadow-md",
                        i > bars.length / 2 ? "right-full" : "left-full",
                      )}
                    >
                      <span className="text-slate-500">{dates.monthYear(b.month)}</span>
                      {lines.map((l) => (
                        <span key={l.key}>
                          <strong className="text-slate-900">{money(l.v)}</strong>{" "}
                          <span className="text-slate-600">{l.label}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="mt-2 ml-16 flex min-w-[36rem]" aria-hidden>
          {bars.map((b) => (
            <span key={b.month} className="flex-1 text-center text-xs text-slate-500">
              {t(`shortMonths.${Number(b.month.slice(5, 7)) as 1}`)}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
